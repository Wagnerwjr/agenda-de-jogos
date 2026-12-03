/** Espelha os DTOs do backend (server/src/queries.ts). */

export type MatchStatus =
  | 'scheduled'
  | 'live'
  | 'finished'
  | 'postponed'
  | 'cancelled'
  | 'suspended'
  | 'abandoned';

export interface TeamRef {
  id: number;
  name: string;
  logoUrl: string | null;
  followed: boolean;
}

export interface Match {
  id: number;
  startsAt: string;
  timeTbd: boolean;
  status: MatchStatus;
  statusDetail: string | null;
  elapsed: number | null;
  round: string | null;
  venue: string | null;
  city: string | null;
  score: { home: number; away: number; homePenalties: number | null; awayPenalties: number | null } | null;
  league: { id: number; name: string; logoUrl: string | null; country: string | null };
  home: TeamRef;
  away: TeamRef;
  leagueFollowed: boolean;
}

export interface League {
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

export interface Team {
  id: number;
  name: string;
  shortName: string | null;
  country: string | null;
  logoUrl: string | null;
  leagues: { id: number; name: string }[];
  followed: boolean;
  notifications: boolean;
}

export interface User {
  id: string;
  timezone: string;
  reminderOffsets: number[];
  resultNotifications: boolean;
  allowedReminderOffsets: number[];
  scheduleDaysAhead: number;
}

export interface FollowState {
  id: number;
  followed: boolean;
  notifications: boolean;
}

export type FollowKind = 'leagues' | 'teams';
