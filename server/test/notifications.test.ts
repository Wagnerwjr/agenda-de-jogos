import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import type { ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';

import { buildApp } from '../src/app.ts';
import { type DB, openDatabase } from '../src/db.ts';
import { MockProvider } from '../src/providers/mock.ts';
import type { ProviderMatch } from '../src/providers/types.ts';
import { dispatchDue, enqueueResultNotifications, reconcileReminders } from '../src/services/notifications.ts';
import type { PushSender } from '../src/services/push.ts';
import { syncCatalog, upsertMatches } from '../src/services/sync.ts';

const MIN = 60_000;
// "Agora" simulado: amanhã às 15:00 UTC (sempre no futuro, pois as rotas usam o relógio real).
const tomorrow = new Date(Date.now() + 86_400_000);
const NOW = Date.UTC(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth(), tomorrow.getUTCDate(), 15);
const TOKEN = 'ExponentPushToken[test-device-0001]';

class FakeSender implements PushSender {
  sent: ExpoPushMessage[] = [];
  async send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    this.sent.push(...messages);
    return messages.map(() => ({ status: 'ok', id: 'r' }));
  }
}

function match(overrides: Partial<ProviderMatch> = {}): ProviderMatch {
  return {
    id: 1,
    leagueId: 9001,
    season: 2026,
    round: 'Rodada 1',
    home: { id: 9101, name: 'Atlético Aurora', shortName: null, country: null, logoUrl: null },
    away: { id: 9102, name: 'Clube Horizonte', shortName: null, country: null, logoUrl: null },
    startsAt: new Date(NOW + 5 * 60 * MIN).toISOString(), // 20:00 UTC
    timeTbd: false,
    status: 'scheduled',
    statusDetail: 'NS',
    elapsed: null,
    homeScore: null,
    awayScore: null,
    homePenalties: null,
    awayPenalties: null,
    venue: null,
    city: null,
    ...overrides,
  };
}

let db: DB;
let sender: FakeSender;
let api: Awaited<ReturnType<typeof buildApp>>;
let auth: { authorization: string };

async function call(method: 'GET' | 'PUT' | 'DELETE' | 'POST' | 'PATCH', url: string, payload?: object) {
  const res = await api.inject({ method, url, payload, headers: auth });
  assert.ok(res.statusCode < 400, `${method} ${url} -> ${res.statusCode} ${res.body}`);
  return res.json();
}

const pending = () =>
  db.prepare(`SELECT * FROM scheduled_notifications WHERE status = 'pending' ORDER BY id`).all() as any[];

beforeEach(async () => {
  db = openDatabase(':memory:');
  sender = new FakeSender();
  const provider = new MockProvider(() => NOW);
  await syncCatalog(db, provider);
  api = await buildApp({ db, provider, sender }, { logger: false, devRoutes: false });
  const res = await api.inject({ method: 'POST', url: '/v1/auth/anonymous', payload: { timezone: 'America/Sao_Paulo' } });
  auth = { authorization: `Bearer ${res.json().token}` };
  await call('POST', '/v1/devices', { pushToken: TOKEN, platform: 'android', permissionGranted: true });
  upsertMatches(db, [match()], NOW);
});

describe('seguir e notificações', () => {
  test('seguir um time não ativa notificações', async () => {
    const r = await call('PUT', '/v1/follows/teams/9101', {});
    assert.equal(r.notifications, false);
    assert.equal(pending().length, 0);
  });

  test('time com notificação ativa gera lembrete 1h antes', async () => {
    await call('PUT', '/v1/follows/teams/9101', { notifications: true });
    const p = pending();
    assert.equal(p.length, 1);
    assert.equal(p[0].send_at, new Date(NOW + 4 * 60 * MIN).toISOString());
  });

  test('liga com notificação ativa gera lembrete', async () => {
    await call('PUT', '/v1/follows/leagues/9001', { notifications: true });
    assert.equal(pending().length, 1);
  });

  test('vários interesses na mesma partida geram um único lembrete', async () => {
    await call('PUT', '/v1/follows/teams/9101', { notifications: true });
    await call('PUT', '/v1/follows/teams/9102', { notifications: true });
    await call('PUT', '/v1/follows/leagues/9001', { notifications: true });
    assert.equal(pending().length, 1);
  });

  test('desativar a notificação ou deixar de seguir cancela o lembrete', async () => {
    await call('PUT', '/v1/follows/teams/9101', { notifications: true });
    await call('PUT', '/v1/follows/teams/9101', { notifications: false });
    assert.equal(pending().length, 0);
    await call('PUT', '/v1/follows/teams/9101', { notifications: true });
    assert.equal(pending().length, 1);
    await call('DELETE', '/v1/follows/teams/9101');
    assert.equal(pending().length, 0);
  });

  test('mais de um horário de lembrete', async () => {
    await call('PATCH', '/v1/me', { reminderOffsets: [60, 15] });
    await call('PUT', '/v1/follows/teams/9101', { notifications: true });
    assert.deepEqual(
      pending().map((p) => p.offset_minutes).sort((a, b) => a - b),
      [15, 60],
    );
  });
});

describe('mudanças na partida', () => {
  beforeEach(async () => {
    await call('PUT', '/v1/follows/teams/9101', { notifications: true });
  });

  test('horário alterado reagenda o lembrete', () => {
    const newStart = new Date(NOW + 8 * 60 * MIN).toISOString();
    const r = upsertMatches(db, [match({ startsAt: newStart })], NOW);
    reconcileReminders(db, { matchIds: r.changedMatchIds }, NOW);
    const p = pending();
    assert.equal(p.length, 1);
    assert.equal(p[0].send_at, new Date(NOW + 7 * 60 * MIN).toISOString());
  });

  for (const status of ['postponed', 'cancelled'] as const) {
    test(`partida ${status} cancela o lembrete`, () => {
      const r = upsertMatches(db, [match({ status })], NOW);
      reconcileReminders(db, { matchIds: r.changedMatchIds }, NOW);
      assert.equal(pending().length, 0);
    });
  }

  test('no envio, um lembrete desatualizado não é enviado', async () => {
    // Partida cancelada sem reconciliação (ex.: falha) — o dispatcher ainda protege.
    upsertMatches(db, [match({ status: 'cancelled' })], NOW);
    const r = await dispatchDue(db, sender, NOW + 4 * 60 * MIN);
    assert.equal(r.sent, 0);
    assert.equal(sender.sent.length, 0);
  });

  test('envia o lembrete no horário com times e hora local', async () => {
    const r = await dispatchDue(db, sender, NOW + 4 * 60 * MIN);
    assert.equal(r.sent, 1);
    assert.equal(sender.sent[0].title, 'Atlético Aurora x Clube Horizonte');
    assert.match(sender.sent[0].body!, /Hoje às 17:00 \(em 1 hora\) · Liga Exemplo Série A/);
    // Não reenvia
    assert.equal((await dispatchDue(db, sender, NOW + 4 * 60 * MIN + MIN)).sent, 0);
  });

  test('fim de jogo gera notificação de resultado (uma vez)', async () => {
    upsertMatches(db, [match({ status: 'live', homeScore: 1, awayScore: 0 })], NOW);
    const r = upsertMatches(db, [match({ status: 'finished', homeScore: 2, awayScore: 0 })], NOW + 6 * 60 * MIN);
    assert.deepEqual(r.finishedMatchIds, [1]);
    const end = NOW + 7 * 60 * MIN;
    assert.equal(enqueueResultNotifications(db, r.finishedMatchIds, end), 1);
    assert.equal(enqueueResultNotifications(db, r.finishedMatchIds, end), 0);
    await dispatchDue(db, sender, end + MIN);
    assert.equal(sender.sent.at(-1)!.title, 'Fim de jogo: Atlético Aurora 2 x 0 Clube Horizonte');
  });

  test('sem notificações de resultado nas preferências, não envia resultado', async () => {
    await call('PATCH', '/v1/me', { resultNotifications: false });
    upsertMatches(db, [match({ status: 'live' })], NOW);
    const r = upsertMatches(db, [match({ status: 'finished', homeScore: 1, awayScore: 1 })], NOW);
    assert.equal(enqueueResultNotifications(db, r.finishedMatchIds), 0);
  });
});

describe('agenda', () => {
  test('lista partidas do intervalo com flags de seguido', async () => {
    await call('PUT', '/v1/follows/teams/9101', {});
    const from = new Date(NOW - 12 * 60 * MIN).toISOString();
    const to = new Date(NOW + 12 * 60 * MIN).toISOString();
    const list = await call('GET', `/v1/matches?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    assert.equal(list.length, 1);
    assert.equal(list[0].home.followed, true);
    assert.equal(list[0].away.followed, false);
  });

  test('busca de times ignora acentos', async () => {
    const list = await call('GET', '/v1/teams?search=gremio');
    assert.equal(list[0].name, 'Grêmio Planalto');
  });

  test('sem token retorna 401', async () => {
    const res = await api.inject({ method: 'GET', url: '/v1/follows' });
    assert.equal(res.statusCode, 401);
  });
});
