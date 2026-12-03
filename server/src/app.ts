import cors from '@fastify/cors';
import Fastify from 'fastify';
import { ZodError } from 'zod';

import { authHook, authRoutes } from './routes/auth.ts';
import { catalogRoutes } from './routes/catalog.ts';
import type { AppContext } from './routes/context.ts';
import { devRoutes } from './routes/dev.ts';
import { followRoutes } from './routes/follows.ts';

export async function buildApp(ctx: AppContext, opts: { logger?: boolean; devRoutes?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? true });
  await app.register(cors, { origin: true });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: 'Requisição inválida', issues: err.issues });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply.status(status).send({ error: status >= 500 ? 'Erro interno' : (err as Error).message });
  });

  app.addHook('onRequest', authHook(ctx));

  app.get('/health', async () => {
    const last = ctx.db
      .prepare('SELECT job, ok, message, created_at FROM sync_log ORDER BY id DESC LIMIT 5')
      .all();
    const counts = ctx.db
      .prepare('SELECT (SELECT COUNT(*) FROM leagues) AS leagues, (SELECT COUNT(*) FROM teams) AS teams, (SELECT COUNT(*) FROM matches) AS matches')
      .get();
    return { ok: true, provider: ctx.provider.name, quota: ctx.provider.quota?.() ?? null, counts, lastJobs: last };
  });

  authRoutes(app, ctx);
  catalogRoutes(app, ctx);
  followRoutes(app, ctx);
  if (opts.devRoutes) devRoutes(app, ctx);

  return app;
}
