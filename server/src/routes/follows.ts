import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { nowIso } from '../db.ts';
import { listLeagues, listTeams } from '../queries.ts';
import { reconcileReminders } from '../services/notifications.ts';
import { isValidPushToken } from '../services/push.ts';
import type { AppContext } from './context.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const followBody = z.object({ notifications: z.boolean().optional() });
const notFound = () => Object.assign(new Error('Não encontrado'), { statusCode: 404 });

export function followRoutes(app: FastifyInstance, { db }: AppContext) {
  /** Central de interesses: tudo que o usuário segue. */
  app.get('/v1/follows', async (req) => ({
    leagues: listLeagues(db, req.userId, '', true),
    teams: listTeams(db, req.userId, { search: '', onlyFollowed: true, limit: 500, offset: 0 }),
  }));

  /**
   * Seguir (ou alterar notificações de) uma liga/time. Seguir NÃO ativa notificações por padrão.
   * Se "notifications" for omitido, mantém o valor atual.
   */
  for (const kind of ['leagues', 'teams'] as const) {
    const table = kind === 'leagues' ? 'followed_leagues' : 'followed_teams';
    const column = kind === 'leagues' ? 'league_id' : 'team_id';
    const entity = kind === 'leagues' ? 'leagues' : 'teams';

    app.put(`/v1/follows/${kind}/:id`, async (req) => {
      const { id } = idParam.parse(req.params);
      const body = followBody.parse(req.body ?? {});
      if (!db.prepare(`SELECT 1 FROM ${entity} WHERE id = ?`).get(id)) throw notFound();

      db.prepare(
        `INSERT INTO ${table} (user_id, ${column}, notifications, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, ${column}) DO UPDATE SET notifications = COALESCE(?, ${table}.notifications)`,
      ).run(
        req.userId,
        id,
        body.notifications ? 1 : 0,
        nowIso(),
        body.notifications === undefined ? null : body.notifications ? 1 : 0,
      );
      reconcileReminders(db, { userId: req.userId });
      const row = db
        .prepare(`SELECT notifications FROM ${table} WHERE user_id = ? AND ${column} = ?`)
        .get(req.userId, id) as { notifications: number };
      return { id, followed: true, notifications: !!row.notifications };
    });

    app.delete(`/v1/follows/${kind}/:id`, async (req) => {
      const { id } = idParam.parse(req.params);
      db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND ${column} = ?`).run(req.userId, id);
      reconcileReminders(db, { userId: req.userId });
      return { id, followed: false, notifications: false };
    });
  }

  /** Cadastro/atualização do token push do aparelho. */
  app.post('/v1/devices', async (req) => {
    const body = z
      .object({
        pushToken: z.string().min(10).max(200).refine(isValidPushToken, 'token Expo inválido'),
        platform: z.enum(['android', 'ios']),
        permissionGranted: z.boolean(),
      })
      .parse(req.body);
    // Se o aparelho já estava ligado a outro usuário (ex.: reinstalação), passa a pertencer ao atual.
    db.prepare(
      `INSERT INTO devices (user_id, push_token, platform, permission_granted, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(push_token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform,
         permission_granted = excluded.permission_granted, updated_at = excluded.updated_at`,
    ).run(req.userId, body.pushToken, body.platform, body.permissionGranted ? 1 : 0, nowIso());
    return { ok: true };
  });

  /** O app informa quando a permissão foi revogada nas configurações do sistema. */
  app.post('/v1/devices/permission', async (req) => {
    const body = z.object({ pushToken: z.string(), permissionGranted: z.boolean() }).parse(req.body);
    db.prepare('UPDATE devices SET permission_granted = ?, updated_at = ? WHERE push_token = ? AND user_id = ?').run(
      body.permissionGranted ? 1 : 0,
      nowIso(),
      body.pushToken,
      req.userId,
    );
    return { ok: true };
  });
}
