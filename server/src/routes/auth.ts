import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { ALLOWED_REMINDER_OFFSETS, config, DEFAULT_REMINDER_OFFSETS } from '../config.ts';
import { nowIso } from '../db.ts';
import { reconcileReminders } from '../services/notifications.ts';
import type { AppContext } from './context.ts';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const timezoneSchema = z.string().max(64).refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'fuso horário inválido');

interface UserRow {
  id: string;
  timezone: string;
  reminder_offsets: string;
  result_notifications: number;
  created_at: string;
}

const toUser = (u: UserRow) => ({
  id: u.id,
  timezone: u.timezone,
  reminderOffsets: JSON.parse(u.reminder_offsets) as number[],
  resultNotifications: !!u.result_notifications,
  createdAt: u.created_at,
  allowedReminderOffsets: ALLOWED_REMINDER_OFFSETS,
  /** Quantos dias à frente a agenda tem dados (o app mostra só esses dias). */
  scheduleDaysAhead: config.syncDaysAhead,
});

/**
 * Conta anônima: o app gera a conta na primeira abertura e guarda o token no aparelho.
 * Login com e-mail/Google pode ser acoplado depois, vinculando a este mesmo usuário.
 */
export function authRoutes(app: FastifyInstance, { db }: AppContext) {
  app.post('/v1/auth/anonymous', async (req) => {
    const body = z.object({ timezone: timezoneSchema.optional() }).parse(req.body ?? {});
    const token = randomBytes(32).toString('base64url');
    const id = randomUUID();
    db.prepare(
      'INSERT INTO users (id, token_hash, timezone, reminder_offsets, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, hashToken(token), body.timezone ?? 'America/Sao_Paulo', JSON.stringify(DEFAULT_REMINDER_OFFSETS), nowIso());
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
    return { token, user: toUser(user) };
  });

  app.get('/v1/me', async (req) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId) as unknown as UserRow;
    return toUser(user);
  });

  app.patch('/v1/me', async (req) => {
    const body = z
      .object({
        timezone: timezoneSchema.optional(),
        reminderOffsets: z
          .array(z.number().int().refine((n) => ALLOWED_REMINDER_OFFSETS.includes(n), 'antecedência não permitida'))
          .max(ALLOWED_REMINDER_OFFSETS.length)
          .optional(),
        resultNotifications: z.boolean().optional(),
      })
      .parse(req.body ?? {});

    if (body.timezone) db.prepare('UPDATE users SET timezone = ? WHERE id = ?').run(body.timezone, req.userId);
    if (body.resultNotifications !== undefined) {
      db.prepare('UPDATE users SET result_notifications = ? WHERE id = ?').run(
        body.resultNotifications ? 1 : 0,
        req.userId,
      );
    }
    if (body.reminderOffsets) {
      const offsets = [...new Set(body.reminderOffsets)].sort((a, b) => a - b);
      db.prepare('UPDATE users SET reminder_offsets = ? WHERE id = ?').run(JSON.stringify(offsets), req.userId);
      reconcileReminders(db, { userId: req.userId });
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId) as unknown as UserRow;
    return toUser(user);
  });
}

/** Hook de autenticação: exige "Authorization: Bearer <token>" em todas as rotas exceto as públicas. */
export function authHook({ db }: AppContext) {
  const publicRoutes = new Set(['/v1/auth/anonymous', '/health']);
  return async (req: FastifyRequest) => {
    if (req.method === 'OPTIONS' || publicRoutes.has(req.routeOptions.url ?? '')) return;
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const row = token
      ? (db.prepare('SELECT id FROM users WHERE token_hash = ?').get(hashToken(token)) as { id: string } | undefined)
      : undefined;
    if (!row) {
      const err = new Error('Não autenticado') as Error & { statusCode: number };
      err.statusCode = 401;
      throw err;
    }
    req.userId = row.id;
  };
}
