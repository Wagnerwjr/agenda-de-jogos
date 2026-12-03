import type { DB } from './db.ts';

/** Formatos devolvidos pela API (DTOs). O app mobile espelha estes tipos em src/api/types.ts. */

export interface MatchDTO {
  id: number;
  startsAt: string;
  timeTbd: boolean;
  status: string;
  statusDetail: string | null;
  elapsed: number | null;
  round: string | null;
  venue: string | null;
  city: string | null;
  score: { home: number; away: number; homePenalties: number | null; awayPenalties: number | null } | null;
  league: { id: number; name: string; logoUrl: string | null; country: string | null };
  home: { id: number; name: string; logoUrl: string | null; followed: boolean };
  away: { id: number; name: string; logoUrl: string | null; followed: boolean };
  leagueFollowed: boolean;
}

export interface LeagueDTO {
  id: number;
  name: string;
  type: string | null;
  country: string | null;
  countryFlagUrl: string | null;
  logoUrl: string | null;
  season: number | null;
  sport: 'football';
  followed: boolean;
  notifications: boolean;
}

export interface TeamDTO {
  id: number;
  name: string;
  shortName: string | null;
  country: string | null;
  logoUrl: string | null;
  leagues: { id: number; name: string }[];
  followed: boolean;
  notifications: boolean;
}

const MATCH_SELECT = `
  SELECT m.*, l.name AS league_name, l.logo_url AS league_logo, l.country AS league_country,
         h.name AS home_name, h.logo_url AS home_logo, a.name AS away_name, a.logo_url AS away_logo,
         EXISTS(SELECT 1 FROM followed_teams f WHERE f.user_id = :userId AND f.team_id = m.home_team_id) AS home_followed,
         EXISTS(SELECT 1 FROM followed_teams f WHERE f.user_id = :userId AND f.team_id = m.away_team_id) AS away_followed,
         EXISTS(SELECT 1 FROM followed_leagues f WHERE f.user_id = :userId AND f.league_id = m.league_id) AS league_followed
  FROM matches m
  JOIN leagues l ON l.id = m.league_id
  JOIN teams h ON h.id = m.home_team_id
  JOIN teams a ON a.id = m.away_team_id`;

type Row = Record<string, any>;

function toMatch(r: Row): MatchDTO {
  const hasScore = r.home_score != null && r.away_score != null;
  return {
    id: r.id,
    startsAt: r.starts_at,
    timeTbd: !!r.time_tbd,
    status: r.status,
    statusDetail: r.status_detail,
    elapsed: r.elapsed,
    round: r.round,
    venue: r.venue,
    city: r.city,
    score: hasScore
      ? { home: r.home_score, away: r.away_score, homePenalties: r.home_penalties, awayPenalties: r.away_penalties }
      : null,
    league: { id: r.league_id, name: r.league_name, logoUrl: r.league_logo, country: r.league_country },
    home: { id: r.home_team_id, name: r.home_name, logoUrl: r.home_logo, followed: !!r.home_followed },
    away: { id: r.away_team_id, name: r.away_name, logoUrl: r.away_logo, followed: !!r.away_followed },
    leagueFollowed: !!r.league_followed,
  };
}

export function listMatches(
  db: DB,
  userId: string,
  opts: { from: string; to: string; followedOnly?: boolean },
): MatchDTO[] {
  const followedFilter = opts.followedOnly
    ? `AND (EXISTS(SELECT 1 FROM followed_teams f WHERE f.user_id = :userId AND f.team_id IN (m.home_team_id, m.away_team_id))
         OR EXISTS(SELECT 1 FROM followed_leagues f WHERE f.user_id = :userId AND f.league_id = m.league_id))`
    : '';
  const rows = db
    .prepare(
      `${MATCH_SELECT} WHERE m.starts_at >= :from AND m.starts_at < :to ${followedFilter}
       ORDER BY m.starts_at, l.name, m.id`,
    )
    .all({ userId, from: opts.from, to: opts.to }) as Row[];
  return rows.map(toMatch);
}

export function getMatch(db: DB, userId: string, id: number): MatchDTO | null {
  const row = db.prepare(`${MATCH_SELECT} WHERE m.id = :id`).get({ userId, id }) as Row | undefined;
  return row ? toMatch(row) : null;
}

/** Próximas partidas e resultados recentes de uma liga ou time. */
export function matchesFor(db: DB, userId: string, filter: { leagueId?: number; teamId?: number }, now = Date.now()) {
  const where = filter.leagueId
    ? 'm.league_id = :ref'
    : '(m.home_team_id = :ref OR m.away_team_id = :ref)';
  const ref = filter.leagueId ?? filter.teamId!;
  const nowIso = new Date(now).toISOString();
  const upcoming = db
    .prepare(
      `${MATCH_SELECT} WHERE ${where} AND (m.starts_at >= :now OR m.status IN ('live', 'suspended'))
       AND m.status <> 'finished' ORDER BY m.starts_at LIMIT 15`,
    )
    .all({ userId, ref, now: nowIso }) as Row[];
  const recent = db
    .prepare(`${MATCH_SELECT} WHERE ${where} AND m.status = 'finished' ORDER BY m.starts_at DESC LIMIT 10`)
    .all({ userId, ref }) as Row[];
  return { upcoming: upcoming.map(toMatch), recent: recent.map(toMatch) };
}

const likePattern = (search: string) => `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function toLeague(r: Row): LeagueDTO {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    country: r.country,
    countryFlagUrl: r.country_flag_url,
    logoUrl: r.logo_url,
    season: r.current_season,
    sport: 'football',
    followed: !!r.followed,
    notifications: !!r.notifications,
  };
}

const LEAGUE_SELECT = `
  SELECT l.*, f.user_id IS NOT NULL AS followed, COALESCE(f.notifications, 0) AS notifications
  FROM leagues l
  LEFT JOIN followed_leagues f ON f.league_id = l.id AND f.user_id = :userId`;

export function listLeagues(db: DB, userId: string, search: string, onlyFollowed = false): LeagueDTO[] {
  const rows = db
    .prepare(
      `${LEAGUE_SELECT} WHERE l.search_name LIKE :pattern ESCAPE '\\' ${onlyFollowed ? 'AND f.user_id IS NOT NULL' : ''}
       ORDER BY l.name`,
    )
    .all({ userId, pattern: likePattern(search) }) as Row[];
  return rows.map(toLeague);
}

export function getLeague(db: DB, userId: string, id: number): LeagueDTO | null {
  const row = db.prepare(`${LEAGUE_SELECT} WHERE l.id = :id`).get({ userId, id }) as Row | undefined;
  return row ? toLeague(row) : null;
}

const TEAM_SELECT = `
  SELECT t.*, f.user_id IS NOT NULL AS followed, COALESCE(f.notifications, 0) AS notifications,
    (SELECT json_group_array(json_object('id', x.id, 'name', x.name)) FROM (
       SELECT DISTINCT l.id, l.name FROM league_teams lt JOIN leagues l ON l.id = lt.league_id
       WHERE lt.team_id = t.id ORDER BY l.name) x) AS leagues_json
  FROM teams t
  LEFT JOIN followed_teams f ON f.team_id = t.id AND f.user_id = :userId`;

function toTeam(r: Row): TeamDTO {
  return {
    id: r.id,
    name: r.name,
    shortName: r.short_name,
    country: r.country,
    logoUrl: r.logo_url,
    leagues: JSON.parse(r.leagues_json ?? '[]'),
    followed: !!r.followed,
    notifications: !!r.notifications,
  };
}

export function listTeams(
  db: DB,
  userId: string,
  opts: { search: string; leagueId?: number; onlyFollowed?: boolean; limit: number; offset: number },
): TeamDTO[] {
  const rows = db
    .prepare(
      `${TEAM_SELECT}
       WHERE t.search_name LIKE :pattern ESCAPE '\\'
         AND (:leagueId IS NULL OR EXISTS(SELECT 1 FROM league_teams lt WHERE lt.team_id = t.id AND lt.league_id = :leagueId))
         ${opts.onlyFollowed ? 'AND f.user_id IS NOT NULL' : ''}
       ORDER BY t.name LIMIT :limit OFFSET :offset`,
    )
    .all({
      userId,
      pattern: likePattern(opts.search),
      leagueId: opts.leagueId ?? null,
      limit: opts.limit,
      offset: opts.offset,
    }) as Row[];
  return rows.map(toTeam);
}

export function getTeam(db: DB, userId: string, id: number): TeamDTO | null {
  const row = db.prepare(`${TEAM_SELECT} WHERE t.id = :id`).get({ userId, id }) as Row | undefined;
  return row ? toTeam(row) : null;
}
