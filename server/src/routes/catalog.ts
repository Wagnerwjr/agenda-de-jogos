import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { searchKey } from '../db.ts';
import { getLeague, getMatch, getTeam, listLeagues, listMatches, listTeams, matchesFor } from '../queries.ts';
import type { AppContext } from './context.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const notFound = () => Object.assign(new Error('Não encontrado'), { statusCode: 404 });

export function catalogRoutes(app: FastifyInstance, { db }: AppContext) {
  /**
   * Partidas entre "from" e "to" (ISO). O app calcula o início/fim do dia no fuso do aparelho,
   * então "hoje" respeita o horário local do usuário.
   */
  app.get('/v1/matches', async (req) => {
    const q = z
      .object({
        from: z.iso.datetime({ offset: true }),
        to: z.iso.datetime({ offset: true }),
        followedOnly: z.enum(['true', 'false']).optional(),
      })
      .parse(req.query);
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to <= from || to.getTime() - from.getTime() > 3 * 86_400_000) {
      throw Object.assign(new Error('Intervalo inválido (máximo de 3 dias)'), { statusCode: 400 });
    }
    return listMatches(db, req.userId, {
      from: from.toISOString(),
      to: to.toISOString(),
      followedOnly: q.followedOnly === 'true',
    });
  });

  app.get('/v1/matches/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    return getMatch(db, req.userId, id) ?? Promise.reject(notFound());
  });

  app.get('/v1/leagues', async (req) => {
    const q = z.object({ search: z.string().max(60).default('') }).parse(req.query);
    return listLeagues(db, req.userId, searchKey(q.search));
  });

  app.get('/v1/leagues/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const league = getLeague(db, req.userId, id);
    if (!league) throw notFound();
    return { league, ...matchesFor(db, req.userId, { leagueId: id }) };
  });

  app.get('/v1/teams', async (req) => {
    const q = z
      .object({
        search: z.string().max(60).default(''),
        leagueId: z.coerce.number().int().positive().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(req.query);
    return listTeams(db, req.userId, { ...q, search: searchKey(q.search) });
  });

  app.get('/v1/teams/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const team = getTeam(db, req.userId, id);
    if (!team) throw notFound();
    return { team, ...matchesFor(db, req.userId, { teamId: id }) };
  });
}
