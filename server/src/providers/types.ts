/**
 * Contrato que qualquer fonte de dados esportivos precisa cumprir.
 * Para trocar de provedor (Sportmonks, football-data.org...), implemente esta interface.
 */

export type MatchStatus =
  | 'scheduled'
  | 'live'
  | 'finished'
  | 'postponed'
  | 'cancelled'
  | 'suspended'
  | 'abandoned';

export interface ProviderLeague {
  id: number;
  name: string;
  type: string | null; // 'league' | 'cup'
  country: string | null;
  countryFlagUrl: string | null;
  logoUrl: string | null;
  currentSeason: number | null;
}

export interface ProviderTeam {
  id: number;
  name: string;
  shortName: string | null;
  country: string | null;
  logoUrl: string | null;
}

export interface ProviderMatch {
  id: number;
  leagueId: number;
  season: number | null;
  round: string | null;
  home: ProviderTeam;
  away: ProviderTeam;
  startsAt: string; // ISO UTC
  timeTbd: boolean;
  status: MatchStatus;
  statusDetail: string | null; // código original (ex.: "1H", "HT", "FT")
  elapsed: number | null;
  homeScore: number | null;
  awayScore: number | null;
  homePenalties: number | null;
  awayPenalties: number | null;
  venue: string | null;
  city: string | null;
  /** Dados da liga vindos junto com a partida (reserva caso o catálogo de ligas não tenha sido carregado). */
  leagueInfo?: ProviderLeague;
}

export interface SportsDataProvider {
  readonly name: string;
  /** Se false, jogos em andamento são atualizados consultando por data (ex.: plano gratuito). */
  readonly supportsIdsLookup: boolean;
  /** Requisições restantes no dia, quando o provedor informa. */
  quota?(): { remaining: number | null; limit: number | null };
  /** Ligas suportadas, com a temporada atual. */
  getLeagues(): Promise<ProviderLeague[]>;
  /** Times de uma liga em uma temporada. */
  getTeams(leagueId: number, season: number): Promise<ProviderTeam[]>;
  /** Partidas das ligas suportadas em um dia (data UTC no formato YYYY-MM-DD). */
  getMatchesByDate(dateUtc: string): Promise<ProviderMatch[]>;
  /** Estado atual de partidas específicas (usado para acompanhar jogos ao vivo). */
  getMatchesByIds(ids: number[]): Promise<ProviderMatch[]>;
}
