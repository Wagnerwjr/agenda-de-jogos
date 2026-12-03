import type { FastifyBaseLogger } from 'fastify';

import { config } from '../config.ts';
import type { DB } from '../db.ts';
import type { SportsDataProvider } from '../providers/types.ts';
import { dispatchDue, enqueueResultNotifications, reconcileReminders } from './notifications.ts';
import type { PushSender } from './push.ts';
import { type SyncResult, logJob, pollLive, syncCatalog, syncSchedule } from './sync.ts';

/**
 * Agendador simples em processo. Cada job tem trava própria para não rodar em paralelo consigo mesmo.
 * Para escalar horizontalmente, mova isto para um worker único (ou fila) separado da API.
 */
export class JobRunner {
  private timers: NodeJS.Timeout[] = [];
  private running = new Set<string>();
  private readonly db: DB;
  private readonly provider: SportsDataProvider;
  private readonly sender: PushSender;
  private readonly log: FastifyBaseLogger;

  constructor(db: DB, provider: SportsDataProvider, sender: PushSender, log: FastifyBaseLogger) {
    this.db = db;
    this.provider = provider;
    this.sender = sender;
    this.log = log;
  }

  private async guard(name: string, fn: () => Promise<void>) {
    if (this.running.has(name)) return;
    this.running.add(name);
    try {
      await fn();
    } catch (err) {
      this.log.error({ err, job: name }, 'falha no job');
      logJob(this.db, name, false, (err as Error).message);
    } finally {
      this.running.delete(name);
    }
  }

  private afterSync(r: SyncResult) {
    const reminders = reconcileReminders(this.db, { matchIds: r.changedMatchIds });
    const results = enqueueResultNotifications(this.db, r.finishedMatchIds);
    if (reminders.created || reminders.cancelled || results) {
      this.log.info({ ...reminders, results }, 'notificações reavaliadas');
    }
  }

  catalog = () => this.guard('catalog', () => syncCatalog(this.db, this.provider));

  schedule = () =>
    this.guard('schedule', async () => {
      this.afterSync(await syncSchedule(this.db, this.provider, config.syncDaysAhead));
    });

  live = () =>
    this.guard('live', async () => {
      this.afterSync(await pollLive(this.db, this.provider));
    });

  dispatch = () =>
    this.guard('dispatch', async () => {
      const r = await dispatchDue(this.db, this.sender);
      if (r.sent || r.failed || r.skipped) this.log.info(r, 'push processado');
    });

  async start() {
    await this.catalog();
    await this.schedule();
    // Reconciliação completa no boot (cobre mudanças feitas enquanto o servidor estava parado).
    reconcileReminders(this.db);
    await this.live();

    const every = (seconds: number, fn: () => Promise<void>) => {
      this.timers.push(setInterval(fn, seconds * 1000));
    };
    every(config.catalogSyncSeconds, this.catalog);
    every(config.scheduleSyncSeconds, this.schedule);
    every(config.livePollSeconds, this.live);
    every(config.dispatchSeconds, this.dispatch);
    void this.dispatch();
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }
}
