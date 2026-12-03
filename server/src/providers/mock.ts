import type { MatchStatus, ProviderLeague, ProviderMatch, ProviderTeam, SportsDataProvider } from './types.ts';

/**
 * Provedor FICTÍCIO para desenvolvimento, sem chave de API.
 * Times e ligas são inventados (sem logotipos). As partidas são geradas a partir do momento
 * em que o servidor inicia e mudam de status com o relógio, para permitir testar:
 *  - lembrete: uma partida começa ~62 min após o boot (lembrete de 1h sai em ~2 min);
 *  - resultado: uma partida já está no 2º tempo e termina ~10 min após o boot;
 *  - partidas adiadas e canceladas.
 */

const LEAGUES: ProviderLeague[] = [
  { id: 9001, name: 'Liga Exemplo Série A', type: 'league', country: 'Exemplolândia', countryFlagUrl: null, logoUrl: null, currentSeason: 2026 },
  { id: 9002, name: 'Liga Exemplo Série B', type: 'league', country: 'Exemplolândia', countryFlagUrl: null, logoUrl: null, currentSeason: 2026 },
  { id: 9003, name: 'Copa Exemplo', type: 'cup', country: 'Exemplolândia', countryFlagUrl: null, logoUrl: null, currentSeason: 2026 },
];

const TEAM_NAMES_A = [
  'Atlético Aurora', 'Clube Horizonte', 'EC Ventania', 'Real Serrano', 'União Litoral',
  'Sport Vale Verde', 'Grêmio Planalto', 'Estrela do Norte', 'Ferroviário Central', 'Náutico das Dunas',
];
const TEAM_NAMES_B = ['Operário Ribeira', 'Cometa do Cerrado', 'Bandeirante FC', 'Leões do Sul', 'Pinheiral EC', 'Maré Alta FC'];

const team = (id: number, name: string): ProviderTeam => ({
  id,
  name,
  shortName: name.replace(/^(EC|FC|Clube|Sport|Real|Grêmio|Atlético|União)\s+/, '').slice(0, 3).toUpperCase(),
  country: 'Exemplolândia',
  logoUrl: null,
});

const TEAMS_A = TEAM_NAMES_A.map((n, i) => team(9101 + i, n));
const TEAMS_B = TEAM_NAMES_B.map((n, i) => team(9201 + i, n));
const TEAMS_CUP = [...TEAMS_A.slice(0, 4), ...TEAMS_B.slice(0, 4)];

const MATCH_DURATION_MIN = 115;
const MINUTE = 60_000;

interface MockFixture {
  id: number;
  league: ProviderLeague;
  home: ProviderTeam;
  away: ProviderTeam;
  startsAt: number;
  forcedStatus?: MatchStatus;
  venue: string;
}

/** Pseudoaleatório determinístico a partir de um número. */
function rand(seed: number) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

export class MockProvider implements SportsDataProvider {
  readonly name = 'mock';
  readonly supportsIdsLookup = true;
  private fixtures: MockFixture[] = [];
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
    this.generate(this.now());
  }

  private generate(boot: number) {
    let nextId = 9_000_001;
    const push = (f: Omit<MockFixture, 'id' | 'venue'>) => {
      this.fixtures.push({ ...f, id: nextId++, venue: `Estádio ${f.home.name}` });
    };

    // Horários "de Brasília" (UTC-3): 13h, 16h, 18h30, 19h, 21h30.
    const slotsUtc = [16 * 60, 19 * 60, 21 * 60 + 30, 22 * 60, 24 * 60 + 30];
    const todayUtc = Date.UTC(new Date(boot).getUTCFullYear(), new Date(boot).getUTCMonth(), new Date(boot).getUTCDate());

    for (let day = -2; day <= 8; day++) {
      const dayStart = todayUtc + day * 24 * 60 * MINUTE;
      const pool = day % 3 === 0 ? TEAMS_CUP : day % 2 === 0 ? TEAMS_B : TEAMS_A;
      const league = pool === TEAMS_CUP ? LEAGUES[2] : pool === TEAMS_B ? LEAGUES[1] : LEAGUES[0];
      const rotation = ((day % pool.length) + pool.length) % pool.length;
      const rotated = [...pool.slice(rotation), ...pool.slice(0, rotation)];
      for (let i = 0; i + 1 < rotated.length && i / 2 < slotsUtc.length; i += 2) {
        push({ league, home: rotated[i], away: rotated[i + 1], startsAt: dayStart + slotsUtc[i / 2] * MINUTE });
      }
    }

    // Partidas especiais relativas ao boot do servidor.
    const roundTo5 = (t: number) => Math.round(t / (5 * MINUTE)) * 5 * MINUTE;
    push({ league: LEAGUES[0], home: TEAMS_A[0], away: TEAMS_A[1], startsAt: roundTo5(boot + 62 * MINUTE) });
    push({ league: LEAGUES[0], home: TEAMS_A[2], away: TEAMS_A[3], startsAt: boot - (MATCH_DURATION_MIN - 10) * MINUTE });
    push({ league: LEAGUES[1], home: TEAMS_B[0], away: TEAMS_B[1], startsAt: roundTo5(boot + 26 * 60 * MINUTE), forcedStatus: 'postponed' });
    push({ league: LEAGUES[2], home: TEAMS_A[4], away: TEAMS_B[2], startsAt: roundTo5(boot + 50 * 60 * MINUTE), forcedStatus: 'cancelled' });
  }

  /** Rota de desenvolvimento: altera o horário de uma partida (simula remarcação). */
  shiftMatch(id: number, minutes: number): boolean {
    const f = this.fixtures.find((x) => x.id === id);
    if (!f) return false;
    f.startsAt += minutes * MINUTE;
    return true;
  }

  /** Rota de desenvolvimento: força um status (ex.: 'postponed', 'cancelled'). */
  setStatus(id: number, status: MatchStatus | null): boolean {
    const f = this.fixtures.find((x) => x.id === id);
    if (!f) return false;
    f.forcedStatus = status ?? undefined;
    return true;
  }

  private toMatch(f: MockFixture): ProviderMatch {
    const now = this.now();
    const minutesIn = Math.floor((now - f.startsAt) / MINUTE);
    let status: MatchStatus = f.forcedStatus ?? 'scheduled';
    let elapsed: number | null = null;
    let statusDetail: string | null = f.forcedStatus ? f.forcedStatus.toUpperCase() : 'NS';
    if (!f.forcedStatus && minutesIn >= 0) {
      if (minutesIn < MATCH_DURATION_MIN) {
        status = 'live';
        // 45 min + 15 de intervalo + 45 min (+ acréscimos)
        if (minutesIn < 47) { elapsed = minutesIn + 1; statusDetail = '1H'; }
        else if (minutesIn < 62) { elapsed = 45; statusDetail = 'HT'; }
        else { elapsed = Math.min(90, minutesIn - 16); statusDetail = '2H'; }
      } else {
        status = 'finished';
        elapsed = 90;
        statusDetail = 'FT';
      }
    }
    // Gols "aparecem" ao longo do jogo de forma determinística.
    const finalHome = Math.floor(rand(f.id) * 4);
    const finalAway = Math.floor(rand(f.id * 7) * 3);
    const progress = status === 'finished' ? 1 : status === 'live' ? Math.min(1, (elapsed ?? 0) / 90) : 0;
    const hasScore = status === 'live' || status === 'finished';

    return {
      id: f.id,
      leagueId: f.league.id,
      season: f.league.currentSeason,
      round: f.league.type === 'cup' ? 'Oitavas de final' : `Rodada ${(f.id % 38) + 1}`,
      home: f.home,
      away: f.away,
      startsAt: new Date(f.startsAt).toISOString(),
      timeTbd: false,
      status,
      statusDetail,
      elapsed,
      homeScore: hasScore ? Math.floor(finalHome * progress) : null,
      awayScore: hasScore ? Math.floor(finalAway * progress) : null,
      homePenalties: null,
      awayPenalties: null,
      venue: f.venue,
      city: null,
    };
  }

  async getLeagues() {
    return LEAGUES;
  }

  async getTeams(leagueId: number) {
    if (leagueId === 9001) return TEAMS_A;
    if (leagueId === 9002) return TEAMS_B;
    if (leagueId === 9003) return TEAMS_CUP;
    return [];
  }

  async getMatchesByDate(dateUtc: string) {
    const start = Date.parse(`${dateUtc}T00:00:00Z`);
    const end = start + 24 * 60 * MINUTE;
    return this.fixtures.filter((f) => f.startsAt >= start && f.startsAt < end).map((f) => this.toMatch(f));
  }

  async getMatchesByIds(ids: number[]) {
    const set = new Set(ids);
    return this.fixtures.filter((f) => set.has(f.id)).map((f) => this.toMatch(f));
  }
}
