import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { MockProvider } from '../providers/mock.ts';
import type { AppContext } from './context.ts';

/** Rotas de apoio ao desenvolvimento. Só são registradas com ENABLE_DEV_ROUTES=true. */
export function devRoutes(app: FastifyInstance, { db, sender, provider, jobs }: AppContext) {
  /** Envia um push de teste para os aparelhos do usuário. */
  app.post('/v1/dev/push-test', async (req) => {
    const tokens = (
      db.prepare('SELECT push_token FROM devices WHERE user_id = ? AND permission_granted = 1').all(req.userId) as {
        push_token: string;
      }[]
    ).map((d) => d.push_token);
    if (tokens.length === 0) return { sent: 0, message: 'Nenhum aparelho com permissão de push cadastrado.' };
    const tickets = await sender.send(
      tokens.map((to) => ({ to, title: 'Agenda de Jogos', body: 'Notificação de teste ✅', channelId: 'jogos', sound: 'default' })),
    );
    return { tickets };
  });

  /** Notificações agendadas do usuário (para depuração). */
  app.get('/v1/dev/notifications', async (req) =>
    db
      .prepare(
        `SELECT id, match_id, kind, offset_minutes, send_at, status, last_error, sent_at
         FROM scheduled_notifications WHERE user_id = ? ORDER BY send_at DESC LIMIT 100`,
      )
      .all(req.userId),
  );

  if (provider instanceof MockProvider) {
    const idParam = z.object({ id: z.coerce.number().int() });

    /** Simula remarcação de uma partida (minutos positivos = adiar). */
    app.post('/v1/dev/mock/matches/:id/shift', async (req) => {
      const { id } = idParam.parse(req.params);
      const { minutes } = z.object({ minutes: z.number().int() }).parse(req.body);
      if (!provider.shiftMatch(id, minutes)) throw Object.assign(new Error('Partida não encontrada'), { statusCode: 404 });
      await jobs?.schedule();
      return { ok: true };
    });

    /** Força um status (ex.: "postponed", "cancelled"); null volta ao automático. */
    app.post('/v1/dev/mock/matches/:id/status', async (req) => {
      const { id } = idParam.parse(req.params);
      const { status } = z
        .object({ status: z.enum(['postponed', 'cancelled', 'suspended', 'abandoned']).nullable() })
        .parse(req.body);
      if (!provider.setStatus(id, status)) throw Object.assign(new Error('Partida não encontrada'), { statusCode: 404 });
      await jobs?.schedule();
      return { ok: true };
    });
  }
}
