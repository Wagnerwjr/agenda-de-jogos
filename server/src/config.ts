function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Variável ${name} inválida: ${raw}`);
  return value;
}

/**
 * Ligas padrão (IDs da API-Football), apenas futebol masculino.
 * Confira os IDs no dashboard da API-Football antes de ir para produção.
 */
const DEFAULT_LEAGUE_IDS = [
  71, // Brasileirão Série A
  72, // Brasileirão Série B
  73, // Copa do Brasil
  13, // CONMEBOL Libertadores
  11, // CONMEBOL Sul-Americana
  2, // UEFA Champions League
  3, // UEFA Europa League
  848, // UEFA Conference League
  39, // Premier League
  140, // La Liga
  135, // Serie A (Itália)
  78, // Bundesliga
  61, // Ligue 1
  94, // Primeira Liga (Portugal)
  128, // Liga Profesional (Argentina)
];

const leagueIds = (process.env.SUPPORTED_LEAGUE_IDS ?? '')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);

export const config = {
  port: num('PORT', 3333),
  host: process.env.HOST ?? '0.0.0.0',
  databaseFile: process.env.DATABASE_FILE ?? './data/agenda.db',
  dataProvider: (process.env.DATA_PROVIDER ?? 'mock') as 'mock' | 'api-football',
  apiFootballKey: process.env.API_FOOTBALL_KEY ?? '',
  /** "free" adapta as consultas às restrições do plano gratuito. */
  apiFootballPlan: (process.env.API_FOOTBALL_PLAN ?? 'free') as 'free' | 'paid',
  supportedLeagueIds: leagueIds.length > 0 ? leagueIds : DEFAULT_LEAGUE_IDS,
  scheduleSyncSeconds: num('SCHEDULE_SYNC_SECONDS', 1800),
  livePollSeconds: num('LIVE_POLL_SECONDS', 60),
  catalogSyncSeconds: num('CATALOG_SYNC_SECONDS', 86400),
  dispatchSeconds: num('DISPATCH_SECONDS', 30),
  syncDaysAhead: num('SYNC_DAYS_AHEAD', 7),
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN || undefined,
  enableDevRoutes: process.env.ENABLE_DEV_ROUTES === 'true',
};

/** Intervalo padrão do lembrete (minutos antes do início). */
export const DEFAULT_REMINDER_OFFSETS = [60];
/** Opções de lembrete que o usuário pode escolher (minutos). */
export const ALLOWED_REMINDER_OFFSETS = [15, 30, 60, 120, 180, 1440];
/** Notificação de resultado só é enviada se a partida começou há no máximo isso. */
export const RESULT_NOTIFICATION_MAX_AGE_MS = 6 * 60 * 60 * 1000;
