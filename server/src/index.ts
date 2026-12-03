import { buildApp } from './app.ts';
import { config } from './config.ts';
import { openDatabase } from './db.ts';
import { createProvider } from './providers/index.ts';
import { JobRunner } from './services/jobs.ts';
import { ExpoPushSender } from './services/push.ts';

const db = openDatabase(config.databaseFile);
const provider = createProvider();
const sender = new ExpoPushSender(config.expoAccessToken);
const ctx = { db, provider, sender } as Parameters<typeof buildApp>[0];

const app = await buildApp(ctx, { devRoutes: config.enableDevRoutes });
const jobs = new JobRunner(db, provider, sender, app.log);
ctx.jobs = jobs;

await app.listen({ port: config.port, host: config.host });
app.log.info(`Fonte de dados: ${provider.name}`);

// Sincronização inicial em segundo plano (a API já responde enquanto isso).
jobs.start().catch((err) => app.log.error({ err }, 'falha ao iniciar jobs'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    jobs.stop();
    await app.close();
    db.close();
    process.exit(0);
  });
}
