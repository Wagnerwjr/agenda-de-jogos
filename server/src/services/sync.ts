import { RESULT_NOTIFICATION_MAX_AGE_MS } from '../config.ts';
import { type DB, nowIso, searchKey, transaction } from '../db.ts';
import type { ProviderMatch, ProviderTeam, SportsDataProvider } from '../providers/types.ts';

export interface SyncResult {
  /** Partidas novas ou cuja data/horário/status mudou: os lembretes delas precisam ser reavaliados. */
  changedMatchIds: number[];
  /** Partidas que acabaram de terminar: geram notificação de resultado. */
  finishedMatchIds: number[];
}

export function logJob(db: DB, job: string, ok: boolean, message?: string) {
  db.prepare('INSERT INTO sync_log (job, ok, message, created_at) VALUES (?, ?, ?, ?)').run(
    job,
    ok ? 1 : 0,
    message ?? null,
    nowIso(),
  );
}

function upsertTeam(db: DB, t: ProviderTeam) {
  db.prepare(
    `INSERT INTO teams (id, name, search_name, short_name, country, logo_url, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       search_name = excluded.search_name,
       short_name = COALESCE(excluded.short_name, teams.short_name),
       country = COALESCE(excluded.country, teams.country),
       logo_url = COALESCE(excluded.logo_url, teams.logo_url),
       updated_at = excluded.updated_at`,
  ).run(t.id, t.name, searchKey(t.name), t.shortName, t.country, t.logoUrl, nowIso());
}

function linkTeam(db: DB, leagueId: number, teamId: number, season: number | null) {
  if (season == null) return;
  db.prepare('INSERT OR IGNORE INTO league_teams (league_id, team_id, season) VALUES (?, ?, ?)').run(
    leagueId,
    teamId,
    season,
  );
}

/** Ligas e times. Roda no boot e uma vez por dia. */
export async function syncCatalog(db: DB, provider: SportsDataProvider) {
  const leagues = await provider.getLeagues();
  transaction(db, () => {
    for (const l of leagues) {
      db.prepare(
        `INSERT INTO leagues (id, name, search_name, type, country, country_flag_url, logo_url, current_season, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name, search_name = excluded.search_name, type = excluded.type,
           country = excluded.country, country_flag_url = excluded.country_flag_url,
           logo_url = excluded.logo_url, current_season = COALESCE(excluded.current_season, leagues.current_season),
           updated_at = excluded.updated_at`,
      ).run(l.id, l.name, searchKey(l.name), l.type, l.country, l.countryFlagUrl, l.logoUrl, l.currentSeason, nowIso());
    }
  });

  const errors: string[] = [];
  for (const l of leagues) {
    if (l.currentSeason == null) continue;
    try {
      const teams = await provider.getTeams(l.id, l.currentSeason);
      transaction(db, () => {
        for (const t of teams) {
          upsertTeam(db, t);
          linkTeam(db, l.id, t.id, l.currentSeason);
        }
      });
    } catch (err) {
      errors.push(`liga ${l.id}: ${(err as Error).message}`);
    }
  }
  logJob(db, 'catalog', errors.length === 0, errors.length ? errors.join('; ') : `${leagues.length} ligas`);
}

/** Grava partidas e detecta mudanças relevantes para as notificações. */
export function upsertMatches(db: DB, matches: ProviderMatch[], now = Date.now()): SyncResult {
  const changedMatchIds: number[] = [];
  const finishedMatchIds: number[] = [];
  const knownLeagues = new Set(
    (db.prepare('SELECT id FROM leagues').all() as { id: number }[]).map((r) => r.id),
  );

  transaction(db, () => {
    for (const m of matches) {
      if (!knownLeagues.has(m.leagueId)) {
        // O provedor só devolve ligas suportadas; se o catálogo ainda não as tem, cadastra pela partida.
        if (!m.leagueInfo) continue;
        const l = m.leagueInfo;
        db.prepare(
          `INSERT OR IGNORE INTO leagues (id, name, search_name, type, country, country_flag_url, logo_url, current_season, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(l.id, l.name, searchKey(l.name), l.type, l.country, l.countryFlagUrl, l.logoUrl, l.currentSeason, nowIso());
        knownLeagues.add(l.id);
      }
      upsertTeam(db, m.home);
      upsertTeam(db, m.away);
      linkTeam(db, m.leagueId, m.home.id, m.season);
      linkTeam(db, m.leagueId, m.away.id, m.season);

      const old = db
        .prepare('SELECT starts_at, status, time_tbd FROM matches WHERE id = ?')
        .get(m.id) as { starts_at: string; status: string; time_tbd: number } | undefined;

      db.prepare(
        `INSERT INTO matches (id, league_id, season, round, home_team_id, away_team_id, starts_at, time_tbd, status,
           status_detail, elapsed, home_score, away_score, home_penalties, away_penalties, venue, city, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           league_id = excluded.league_id, season = excluded.season, round = excluded.round,
           home_team_id = excluded.home_team_id, away_team_id = excluded.away_team_id,
           starts_at = excluded.starts_at, time_tbd = excluded.time_tbd, status = excluded.status,
           status_detail = excluded.status_detail, elapsed = excluded.elapsed,
           home_score = excluded.home_score, away_score = excluded.away_score,
           home_penalties = excluded.home_penalties, away_penalties = excluded.away_penalties,
           venue = COALESCE(excluded.venue, matches.venue), city = COALESCE(excluded.city, matches.city),
           updated_at = excluded.updated_at`,
      ).run(
        m.id, m.leagueId, m.season, m.round, m.home.id, m.away.id, m.startsAt, m.timeTbd ? 1 : 0, m.status,
        m.statusDetail, m.elapsed, m.homeScore, m.awayScore, m.homePenalties, m.awayPenalties, m.venue, m.city,
        nowIso(),
      );

      const changed =
        !old || old.starts_at !== m.startsAt || old.status !== m.status || old.time_tbd !== (m.timeTbd ? 1 : 0);
      if (changed) changedMatchIds.push(m.id);

      const justFinished =
        old != null &&
        old.status !== 'finished' &&
        m.status === 'finished' &&
        Date.parse(m.startsAt) > now - RESULT_NOTIFICATION_MAX_AGE_MS;
      if (justFinished) finishedMatchIds.push(m.id);
    }
  });

  return { changedMatchIds, finishedMatchIds };
}

const toUtcDate = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Agenda: de ontem até N dias à frente (datas UTC). */
export async function syncSchedule(
  db: DB,
  provider: SportsDataProvider,
  daysAhead: number,
  now = Date.now(),
): Promise<SyncResult> {
  const result: SyncResult = { changedMatchIds: [], finishedMatchIds: [] };
  const errors: string[] = [];
  let total = 0;
  for (let d = -1; d <= daysAhead; d++) {
    const date = toUtcDate(now + d * 86_400_000);
    try {
      const matches = await provider.getMatchesByDate(date);
      total += matches.length;
      const r = upsertMatches(db, matches, now);
      result.changedMatchIds.push(...r.changedMatchIds);
      result.finishedMatchIds.push(...r.finishedMatchIds);
    } catch (err) {
      errors.push(`${date}: ${(err as Error).message}`);
    }
  }
  logJob(db, 'schedule', errors.length === 0, errors.length ? errors.join('; ') : `${total} partidas`);
  return result;
}

/**
 * Acompanha partidas em andamento ou prestes a começar.
 * Consulta o provedor só quando existe alguma partida nessa janela (economiza requisições).
 */
export async function pollLive(db: DB, provider: SportsDataProvider, now = Date.now()): Promise<SyncResult> {
  const active = db
    .prepare(
      `SELECT id, starts_at FROM matches
       WHERE status IN ('live', 'suspended')
          OR (status = 'scheduled' AND starts_at <= ? AND starts_at >= ?)`,
    )
    .all(new Date(now + 5 * 60_000).toISOString(), new Date(now - 4 * 3_600_000).toISOString()) as {
    id: number;
    starts_at: string;
  }[];

  if (active.length === 0) return { changedMatchIds: [], finishedMatchIds: [] };

  if (provider.supportsIdsLookup) {
    return upsertMatches(db, await provider.getMatchesByIds(active.map((r) => r.id)), now);
  }
  // Sem consulta por id (plano gratuito): uma consulta por data UTC de início dos jogos ativos.
  const dates = [...new Set(active.map((r) => r.starts_at.slice(0, 10)))];
  const matches: ProviderMatch[] = [];
  for (const date of dates) matches.push(...(await provider.getMatchesByDate(date)));
  return upsertMatches(db, matches, now);
}
