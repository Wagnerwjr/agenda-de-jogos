import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type DB = DatabaseSync;

/**
 * Migrações incrementais. Para adicionar uma mudança de schema, acrescente um item ao final.
 * Datas são gravadas como texto ISO-8601 em UTC.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    reminder_offsets TEXT NOT NULL DEFAULT '[60]',
    result_notifications INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE leagues (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    search_name TEXT NOT NULL,
    type TEXT,
    country TEXT,
    country_flag_url TEXT,
    logo_url TEXT,
    current_season INTEGER,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE teams (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    search_name TEXT NOT NULL,
    short_name TEXT,
    country TEXT,
    logo_url TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_teams_search ON teams(search_name);

  CREATE TABLE league_teams (
    league_id INTEGER NOT NULL REFERENCES leagues(id),
    team_id INTEGER NOT NULL REFERENCES teams(id),
    season INTEGER NOT NULL,
    PRIMARY KEY (league_id, team_id, season)
  );
  CREATE INDEX idx_league_teams_team ON league_teams(team_id);

  CREATE TABLE matches (
    id INTEGER PRIMARY KEY,
    league_id INTEGER NOT NULL REFERENCES leagues(id),
    season INTEGER,
    round TEXT,
    home_team_id INTEGER NOT NULL REFERENCES teams(id),
    away_team_id INTEGER NOT NULL REFERENCES teams(id),
    starts_at TEXT NOT NULL,
    time_tbd INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    status_detail TEXT,
    elapsed INTEGER,
    home_score INTEGER,
    away_score INTEGER,
    home_penalties INTEGER,
    away_penalties INTEGER,
    venue TEXT,
    city TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_matches_starts ON matches(starts_at);
  CREATE INDEX idx_matches_league ON matches(league_id, starts_at);
  CREATE INDEX idx_matches_home ON matches(home_team_id, starts_at);
  CREATE INDEX idx_matches_away ON matches(away_team_id, starts_at);

  CREATE TABLE followed_leagues (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    league_id INTEGER NOT NULL REFERENCES leagues(id),
    notifications INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, league_id)
  );
  CREATE INDEX idx_followed_leagues_league ON followed_leagues(league_id);

  CREATE TABLE followed_teams (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id INTEGER NOT NULL REFERENCES teams(id),
    notifications INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, team_id)
  );
  CREATE INDEX idx_followed_teams_team ON followed_teams(team_id);

  CREATE TABLE devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    push_token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL,
    permission_granted INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_devices_user ON devices(user_id);

  CREATE TABLE scheduled_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id INTEGER NOT NULL REFERENCES matches(id),
    kind TEXT NOT NULL,                -- 'reminder' | 'result'
    offset_minutes INTEGER,
    send_at TEXT NOT NULL,
    status TEXT NOT NULL,              -- 'pending' | 'sent' | 'cancelled' | 'failed'
    dedup_key TEXT NOT NULL UNIQUE,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    sent_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_notifications_due ON scheduled_notifications(status, send_at);
  CREATE INDEX idx_notifications_match ON scheduled_notifications(match_id, status);

  CREATE TABLE sync_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job TEXT NOT NULL,
    ok INTEGER NOT NULL,
    message TEXT,
    created_at TEXT NOT NULL
  );
  `,
];

export function openDatabase(file: string): DB {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db: DB) {
  const current = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  for (let i = current; i < MIGRATIONS.length; i++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
}

export function transaction<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Normaliza texto para busca: minúsculas e sem acentos ("São Paulo" -> "sao paulo"). */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export const nowIso = () => new Date().toISOString();
