import type {
  MatchStatus,
  ProviderLeague,
  ProviderMatch,
  ProviderTeam,
  SportsDataProvider,
} from './types.ts';

const BASE_URL = 'https://v3.football.api-sports.io';

/** Códigos de status da API-Football -> status normalizado do app. */
const STATUS_MAP: Record<string, MatchStatus> = {
  TBD: 'scheduled',
  NS: 'scheduled',
  '1H': 'live',
  HT: 'live',
  '2H': 'live',
  ET: 'live',
  BT: 'live',
  P: 'live',
  LIVE: 'live',
  SUSP: 'suspended',
  INT: 'suspended',
  FT: 'finished',
  AET: 'finished',
  PEN: 'finished',
  AWD: 'finished',
  WO: 'finished',
  PST: 'postponed',
  CANC: 'cancelled',
  ABD: 'abandoned',
};

interface ApiResponse<T> {
  errors: unknown;
  results: number;
  response: T[];
}

interface ApiFixture {
  fixture: {
    id: number;
    date: string;
    venue: { name: string | null; city: string | null } | null;
    status: { short: string; elapsed: number | null };
  };
  league: {
    id: number;
    name: string;
    country: string | null;
    logo: string | null;
    flag: string | null;
    season: number | null;
    round: string | null;
  };
  teams: {
    home: { id: number; name: string; logo: string | null };
    away: { id: number; name: string; logo: string | null };
  };
  goals: { home: number | null; away: number | null };
  score: { penalty: { home: number | null; away: number | null } | null };
}

interface ApiLeague {
  league: { id: number; name: string; type: string | null; logo: string | null };
  country: { name: string | null; flag: string | null } | null;
  seasons: { year: number; current: boolean }[] | null;
}

interface ApiTeam {
  team: { id: number; name: string; code: string | null; country: string | null; logo: string | null };
}

/**
 * Plano gratuito (verificado em 2026-12): a consulta por data traz a temporada atual, mas consultas
 * com "season" atual e com "ids" são bloqueadas, e o limite é 100 req/dia e 10 req/min.
 */
export class ApiFootballProvider implements SportsDataProvider {
  readonly name = 'api-football';
  readonly supportsIdsLookup: boolean;
  private readonly key: string;
  private readonly leagueIds: Set<number>;
  private readonly freePlan: boolean;
  private readonly minIntervalMs: number;
  private lastRequestAt = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private remaining: number | null = null;
  private limit: number | null = null;

  constructor(key: string, leagueIds: number[], opts: { freePlan: boolean }) {
    if (!key) throw new Error('API_FOOTBALL_KEY não configurada.');
    this.key = key;
    this.leagueIds = new Set(leagueIds);
    this.freePlan = opts.freePlan;
    this.supportsIdsLookup = !opts.freePlan;
    this.minIntervalMs = opts.freePlan ? 6_500 : 300;
  }

  quota() {
    return { remaining: this.remaining, limit: this.limit };
  }

  /** Requisições em fila, respeitando um intervalo mínimo (limite por minuto do plano). */
  private request<T>(path: string, params: Record<string, string | number>): Promise<T[]> {
    const run = async () => {
      const wait = this.lastRequestAt + this.minIntervalMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.lastRequestAt = Date.now();

      const url = new URL(path, BASE_URL);
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
      const res = await fetch(url, { headers: { 'x-apisports-key': this.key } });
      const remaining = res.headers.get('x-ratelimit-requests-remaining');
      const limit = res.headers.get('x-ratelimit-requests-limit');
      if (remaining != null) this.remaining = Number(remaining);
      if (limit != null) this.limit = Number(limit);
      if (!res.ok) throw new Error(`API-Football ${path}: HTTP ${res.status}`);
      const body = (await res.json()) as ApiResponse<T>;
      // A API responde 200 com "errors" preenchido em caso de chave inválida, limite, plano etc.
      const hasErrors = Array.isArray(body.errors)
        ? body.errors.length > 0
        : body.errors && Object.keys(body.errors as object).length > 0;
      if (hasErrors) throw new Error(`API-Football ${path}: ${JSON.stringify(body.errors)}`);
      return body.response;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async getLeagues(): Promise<ProviderLeague[]> {
    const rows = await this.request<ApiLeague>('/leagues', { current: 'true' });
    return rows
      .filter((r) => this.leagueIds.has(r.league.id))
      .map((r) => ({
        id: r.league.id,
        name: r.league.name,
        type: r.league.type?.toLowerCase() ?? null,
        country: r.country?.name ?? null,
        countryFlagUrl: r.country?.flag ?? null,
        logoUrl: r.league.logo,
        currentSeason: r.seasons?.find((s) => s.current)?.year ?? null,
      }));
  }

  async getTeams(leagueId: number, season: number): Promise<ProviderTeam[]> {
    // Plano gratuito bloqueia a temporada atual: os times são cadastrados a partir das partidas.
    if (this.freePlan) return [];
    const rows = await this.request<ApiTeam>('/teams', { league: leagueId, season });
    return rows.map((r) => ({
      id: r.team.id,
      name: r.team.name,
      shortName: r.team.code,
      country: r.team.country,
      logoUrl: r.team.logo,
    }));
  }

  async getMatchesByDate(dateUtc: string): Promise<ProviderMatch[]> {
    const rows = await this.request<ApiFixture>('/fixtures', { date: dateUtc, timezone: 'UTC' });
    return rows.filter((r) => this.leagueIds.has(r.league.id)).map(toMatch);
  }

  async getMatchesByIds(ids: number[]): Promise<ProviderMatch[]> {
    const result: ProviderMatch[] = [];
    // A API aceita no máximo 20 ids por chamada.
    for (let i = 0; i < ids.length; i += 20) {
      const chunk = ids.slice(i, i + 20);
      const rows = await this.request<ApiFixture>('/fixtures', { ids: chunk.join('-'), timezone: 'UTC' });
      result.push(...rows.map(toMatch));
    }
    return result;
  }
}

function toMatch(r: ApiFixture): ProviderMatch {
  const short = r.fixture.status.short;
  return {
    id: r.fixture.id,
    leagueId: r.league.id,
    season: r.league.season,
    round: r.league.round,
    home: { id: r.teams.home.id, name: r.teams.home.name, shortName: null, country: null, logoUrl: r.teams.home.logo },
    away: { id: r.teams.away.id, name: r.teams.away.name, shortName: null, country: null, logoUrl: r.teams.away.logo },
    startsAt: new Date(r.fixture.date).toISOString(),
    timeTbd: short === 'TBD',
    status: STATUS_MAP[short] ?? 'scheduled',
    statusDetail: short,
    elapsed: r.fixture.status.elapsed,
    homeScore: r.goals.home,
    awayScore: r.goals.away,
    homePenalties: r.score.penalty?.home ?? null,
    awayPenalties: r.score.penalty?.away ?? null,
    venue: r.fixture.venue?.name ?? null,
    city: r.fixture.venue?.city ?? null,
    leagueInfo: {
      id: r.league.id,
      name: r.league.name,
      type: null,
      country: r.league.country,
      countryFlagUrl: r.league.flag,
      logoUrl: r.league.logo,
      currentSeason: r.league.season,
    },
  };
}
