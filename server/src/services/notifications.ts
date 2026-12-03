import type { ExpoPushMessage } from 'expo-server-sdk';

import { RESULT_NOTIFICATION_MAX_AGE_MS } from '../config.ts';
import { type DB, nowIso, transaction } from '../db.ts';
import type { PushSender } from './push.ts';

/**
 * Regras de notificação (seção 4.5 e 7 da especificação):
 *  - Um lembrete por (usuário, partida, horário de início, antecedência): a chave de deduplicação
 *    garante que seguir os dois times e a liga não gera lembretes repetidos.
 *  - Se o horário muda, a chave muda: o lembrete antigo é cancelado e um novo é criado.
 *  - Partida adiada/cancelada/iniciada: lembretes pendentes são cancelados.
 *  - Resultado: uma notificação por (usuário, partida) quando a partida termina.
 */

export const ANDROID_CHANNEL_ID = 'jogos';
const REMINDER_GRACE_MS = 10 * 60_000;

export interface ReconcileScope {
  matchIds?: number[];
  userId?: string;
}

const reminderKey = (userId: string, matchId: number, startsAt: string, offset: number) =>
  `reminder:${userId}:${matchId}:${startsAt}:${offset}`;
const resultKey = (userId: string, matchId: number) => `result:${userId}:${matchId}`;

/**
 * Usuários interessados em cada partida, por time OU liga com notificações ativas.
 * O UNION já elimina a duplicidade entre interesses.
 */
const interestedSql = (matchFilter: string) => `
  WITH interested AS (
    SELECT ft.user_id, m.id AS match_id FROM matches m
      JOIN followed_teams ft ON ft.notifications = 1 AND ft.team_id IN (m.home_team_id, m.away_team_id)
      WHERE ${matchFilter}
    UNION
    SELECT fl.user_id, m.id AS match_id FROM matches m
      JOIN followed_leagues fl ON fl.notifications = 1 AND fl.league_id = m.league_id
      WHERE ${matchFilter}
  )
  SELECT i.user_id, i.match_id, m.starts_at, u.reminder_offsets, u.result_notifications
  FROM interested i
  JOIN matches m ON m.id = i.match_id
  JOIN users u ON u.id = i.user_id
  WHERE (:userId IS NULL OR i.user_id = :userId)`;

const matchScope = `(:matchIds IS NULL OR m.id IN (SELECT value FROM json_each(:matchIds)))`;

function scopeParams(scope: ReconcileScope) {
  return {
    matchIds: scope.matchIds ? JSON.stringify(scope.matchIds) : null,
    userId: scope.userId ?? null,
  };
}

function parseOffsets(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
}

/** Recalcula os lembretes pendentes no escopo informado (partidas e/ou usuário). */
export function reconcileReminders(db: DB, scope: ReconcileScope = {}, now = Date.now()) {
  if (scope.matchIds && scope.matchIds.length === 0) return { created: 0, cancelled: 0 };
  const params = { ...scopeParams(scope), now: new Date(now).toISOString() };

  const rows = db
    .prepare(
      interestedSql(`m.status = 'scheduled' AND m.time_tbd = 0 AND m.starts_at > :now AND ${matchScope}`),
    )
    .all(params) as { user_id: string; match_id: number; starts_at: string; reminder_offsets: string }[];

  const desired = new Map<string, { userId: string; matchId: number; offset: number; sendAt: string }>();
  for (const r of rows) {
    for (const offset of parseOffsets(r.reminder_offsets)) {
      const sendAt = Date.parse(r.starts_at) - offset * 60_000;
      if (sendAt < now - REMINDER_GRACE_MS) continue; // tarde demais para essa antecedência
      desired.set(reminderKey(r.user_id, r.match_id, r.starts_at, offset), {
        userId: r.user_id,
        matchId: r.match_id,
        offset,
        sendAt: new Date(sendAt).toISOString(),
      });
    }
  }

  const pending = db
    .prepare(
      `SELECT n.id, n.dedup_key FROM scheduled_notifications n
       WHERE n.kind = 'reminder' AND n.status = 'pending'
         AND (:matchIds IS NULL OR n.match_id IN (SELECT value FROM json_each(:matchIds)))
         AND (:userId IS NULL OR n.user_id = :userId)`,
    )
    .all(scopeParams(scope)) as { id: number; dedup_key: string }[];

  let created = 0;
  let cancelled = 0;
  const ts = nowIso();
  transaction(db, () => {
    const cancel = db.prepare(
      `UPDATE scheduled_notifications SET status = 'cancelled', last_error = 'no_longer_relevant', updated_at = ?
       WHERE id = ?`,
    );
    for (const p of pending) {
      if (!desired.has(p.dedup_key)) {
        cancel.run(ts, p.id);
        cancelled++;
      }
    }

    const insert = db.prepare(
      `INSERT INTO scheduled_notifications
         (user_id, match_id, kind, offset_minutes, send_at, status, dedup_key, created_at, updated_at)
       VALUES (?, ?, 'reminder', ?, ?, 'pending', ?, ?, ?)
       ON CONFLICT(dedup_key) DO UPDATE SET status = 'pending', last_error = NULL, updated_at = excluded.updated_at
       WHERE scheduled_notifications.status = 'cancelled'`,
    );
    for (const [key, d] of desired) {
      const r = insert.run(d.userId, d.matchId, d.offset, d.sendAt, key, ts, ts);
      if (Number(r.changes) > 0) created++;
    }
  });
  return { created, cancelled };
}

/** Cria notificações de resultado para partidas que acabaram de terminar. */
export function enqueueResultNotifications(db: DB, matchIds: number[], now = Date.now()) {
  if (matchIds.length === 0) return 0;
  const rows = db
    .prepare(interestedSql(`m.status = 'finished' AND ${matchScope}`))
    .all({ ...scopeParams({ matchIds }) }) as { user_id: string; match_id: number; result_notifications: number }[];

  let created = 0;
  const ts = new Date(now).toISOString();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO scheduled_notifications
       (user_id, match_id, kind, offset_minutes, send_at, status, dedup_key, created_at, updated_at)
     VALUES (?, ?, 'result', NULL, ?, 'pending', ?, ?, ?)`,
  );
  transaction(db, () => {
    for (const r of rows) {
      if (!r.result_notifications) continue;
      const res = insert.run(r.user_id, r.match_id, ts, resultKey(r.user_id, r.match_id), ts, ts);
      if (Number(res.changes) > 0) created++;
    }
  });
  return created;
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------

interface DueRow {
  id: number;
  user_id: string;
  match_id: number;
  kind: 'reminder' | 'result';
  offset_minutes: number | null;
  dedup_key: string;
  attempts: number;
  timezone: string;
  starts_at: string;
  time_tbd: number;
  status: string;
  home_score: number | null;
  away_score: number | null;
  home_penalties: number | null;
  away_penalties: number | null;
  home_name: string;
  away_name: string;
  league_name: string;
}

function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso));
}

function dayLabel(iso: string, timeZone: string, now: number) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const target = fmt.format(new Date(iso));
  if (target === fmt.format(new Date(now))) return 'Hoje';
  if (target === fmt.format(new Date(now + 86_400_000))) return 'Amanhã';
  return new Intl.DateTimeFormat('pt-BR', { timeZone, weekday: 'long', day: '2-digit', month: '2-digit' }).format(
    new Date(iso),
  );
}

function offsetLabel(minutes: number) {
  if (minutes % 1440 === 0) return minutes === 1440 ? '1 dia' : `${minutes / 1440} dias`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hora' : `${minutes / 60} horas`;
  return `${minutes} minutos`;
}

export function buildMessage(n: DueRow, now: number): { title: string; body: string } {
  const tz = safeTimeZone(n.timezone);
  if (n.kind === 'reminder') {
    const when = `${dayLabel(n.starts_at, tz, now)} às ${formatTime(n.starts_at, tz)}`;
    const inLabel = n.offset_minutes ? ` (em ${offsetLabel(n.offset_minutes)})` : '';
    return { title: `${n.home_name} x ${n.away_name}`, body: `${when}${inLabel} · ${n.league_name}` };
  }
  if (n.home_score == null || n.away_score == null) {
    return { title: `Fim de jogo: ${n.home_name} x ${n.away_name}`, body: `Placar indisponível · ${n.league_name}` };
  }
  const penalties =
    n.home_penalties != null && n.away_penalties != null
      ? ` · Pênaltis: ${n.home_penalties} x ${n.away_penalties}`
      : '';
  return {
    title: `Fim de jogo: ${n.home_name} ${n.home_score} x ${n.away_score} ${n.away_name}`,
    body: `${n.league_name}${penalties}`,
  };
}

function safeTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: tz });
    return tz;
  } catch {
    return 'America/Sao_Paulo';
  }
}

/** Motivo para não enviar mais (partida mudou desde o agendamento), ou null se ainda é válido. */
function staleReason(n: DueRow, now: number): string | null {
  if (n.kind === 'reminder') {
    if (n.status !== 'scheduled') return `match_${n.status}`;
    if (n.time_tbd) return 'time_tbd';
    if (!n.dedup_key.includes(`:${n.starts_at}:`)) return 'time_changed';
    if (Date.parse(n.starts_at) <= now) return 'match_started';
    return null;
  }
  if (n.status !== 'finished') return `match_${n.status}`;
  if (Date.parse(n.starts_at) < now - RESULT_NOTIFICATION_MAX_AGE_MS) return 'too_old';
  return null;
}

/** Envia as notificações vencidas. Chamado periodicamente pelo agendador. */
export async function dispatchDue(db: DB, sender: PushSender, now = Date.now()) {
  const due = db
    .prepare(
      `SELECT n.id, n.user_id, n.match_id, n.kind, n.offset_minutes, n.dedup_key, n.attempts,
              u.timezone, m.starts_at, m.time_tbd, m.status, m.home_score, m.away_score,
              m.home_penalties, m.away_penalties,
              h.name AS home_name, a.name AS away_name, l.name AS league_name
       FROM scheduled_notifications n
       JOIN users u ON u.id = n.user_id
       JOIN matches m ON m.id = n.match_id
       JOIN teams h ON h.id = m.home_team_id
       JOIN teams a ON a.id = m.away_team_id
       JOIN leagues l ON l.id = m.league_id
       WHERE n.status = 'pending' AND n.send_at <= ?
       ORDER BY n.send_at
       LIMIT 500`,
    )
    .all(new Date(now).toISOString()) as unknown as DueRow[];

  const ts = () => nowIso();
  const setStatus = db.prepare(
    `UPDATE scheduled_notifications
     SET status = ?, last_error = ?, sent_at = ?, attempts = attempts + 1, updated_at = ?
     WHERE id = ?`,
  );
  const devicesOf = db.prepare('SELECT push_token FROM devices WHERE user_id = ? AND permission_granted = 1');

  const messages: ExpoPushMessage[] = [];
  const owners: { notificationId: number; token: string }[] = [];
  let skipped = 0;

  for (const n of due) {
    const reason = staleReason(n, now);
    if (reason) {
      setStatus.run('cancelled', reason, null, ts(), n.id);
      skipped++;
      continue;
    }
    const tokens = (devicesOf.all(n.user_id) as { push_token: string }[]).map((d) => d.push_token);
    if (tokens.length === 0) {
      setStatus.run('failed', 'no_active_device', null, ts(), n.id);
      skipped++;
      continue;
    }
    const { title, body } = buildMessage(n, now);
    for (const token of tokens) {
      messages.push({
        to: token,
        title,
        body,
        sound: 'default',
        priority: 'high',
        channelId: ANDROID_CHANNEL_ID,
        data: { matchId: n.match_id, kind: n.kind },
      });
      owners.push({ notificationId: n.id, token });
    }
  }

  if (messages.length === 0) return { sent: 0, failed: 0, skipped };

  const tickets = await sender.send(messages);
  const outcome = new Map<number, { ok: boolean; error?: string }>();
  const disableDevice = db.prepare('UPDATE devices SET permission_granted = 0, updated_at = ? WHERE push_token = ?');

  tickets.forEach((ticket, i) => {
    const { notificationId, token } = owners[i];
    const current = outcome.get(notificationId) ?? { ok: false };
    if (ticket.status === 'ok') {
      current.ok = true;
    } else {
      current.error = ticket.details?.error ?? ticket.message;
      if (ticket.details?.error === 'DeviceNotRegistered') disableDevice.run(ts(), token);
    }
    outcome.set(notificationId, current);
  });

  let sent = 0;
  let failed = 0;
  transaction(db, () => {
    for (const [id, o] of outcome) {
      if (o.ok) {
        setStatus.run('sent', null, ts(), ts(), id);
        sent++;
      } else {
        setStatus.run('failed', o.error ?? 'unknown', null, ts(), id);
        failed++;
      }
    }
  });
  return { sent, failed, skipped };
}
