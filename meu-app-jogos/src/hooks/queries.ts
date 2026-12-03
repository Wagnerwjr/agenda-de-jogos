import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { api } from '@/api/client';
import type { FollowKind, FollowState, League, Match, Team, User } from '@/api/types';
import { dayRange } from '@/lib/dates';
import { getPushPermission, type PushPermission, requestPushPermissionWithExplanation } from '@/lib/push';
import { useSession } from '@/lib/session';

const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

const hasLive = (matches?: Match[]) => matches?.some((m) => m.status === 'live') ?? false;

function useReady() {
  return useSession().status === 'ready';
}

// ---------------------------------------------------------------------------
// Partidas
// ---------------------------------------------------------------------------

export function useMatches(day: Date, followedOnly: boolean) {
  const { from, to } = dayRange(day);
  return useQuery({
    queryKey: ['matches', from, followedOnly],
    queryFn: () => api<Match[]>(`/v1/matches?${qs({ from, to, followedOnly: followedOnly ? 'true' : undefined })}`),
    enabled: useReady(),
    // Atualiza placares enquanto houver jogo ao vivo.
    refetchInterval: (q) => (hasLive(q.state.data) ? 30_000 : 5 * 60_000),
  });
}

export function useMatch(id: number) {
  return useQuery({
    queryKey: ['match', id],
    queryFn: () => api<Match>(`/v1/matches/${id}`),
    enabled: useReady() && Number.isFinite(id),
    refetchInterval: (q) => (q.state.data?.status === 'live' ? 30_000 : false),
  });
}

// ---------------------------------------------------------------------------
// Ligas e times
// ---------------------------------------------------------------------------

export function useLeagues(search: string) {
  return useQuery({
    queryKey: ['leagues', search],
    queryFn: () => api<League[]>(`/v1/leagues?${qs({ search })}`),
    enabled: useReady(),
    placeholderData: (prev) => prev,
  });
}

export function useLeague(id: number) {
  return useQuery({
    queryKey: ['league', id],
    queryFn: () => api<{ league: League; upcoming: Match[]; recent: Match[] }>(`/v1/leagues/${id}`),
    enabled: useReady() && Number.isFinite(id),
  });
}

export function useTeams(search: string, leagueId?: number) {
  return useQuery({
    queryKey: ['teams', search, leagueId ?? null],
    queryFn: () => api<Team[]>(`/v1/teams?${qs({ search, leagueId, limit: 100 })}`),
    enabled: useReady(),
    placeholderData: (prev) => prev,
  });
}

export function useTeam(id: number) {
  return useQuery({
    queryKey: ['team', id],
    queryFn: () => api<{ team: Team; upcoming: Match[]; recent: Match[] }>(`/v1/teams/${id}`),
    enabled: useReady() && Number.isFinite(id),
  });
}

export function useFollows() {
  return useQuery({
    queryKey: ['follows'],
    queryFn: () => api<{ leagues: League[]; teams: Team[] }>('/v1/follows'),
    enabled: useReady(),
  });
}

// ---------------------------------------------------------------------------
// Seguir / notificações
// ---------------------------------------------------------------------------

type Patch = { followed: boolean; notifications: boolean };

/** Atualiza otimistamente o item em todas as listas em cache, para a interface responder na hora. */
function patchCaches(qc: QueryClient, kind: FollowKind, id: number, patch: Patch) {
  const apply = <T extends { id: number }>(item: T): T => (item.id === id ? { ...item, ...patch } : item);
  if (kind === 'leagues') {
    qc.setQueriesData<League[]>({ queryKey: ['leagues'] }, (old) => old?.map(apply));
    qc.setQueriesData<{ league: League }>({ queryKey: ['league', id] }, (old) =>
      old ? { ...old, league: apply(old.league) } : old,
    );
  } else {
    qc.setQueriesData<Team[]>({ queryKey: ['teams'] }, (old) => old?.map(apply));
    qc.setQueriesData<{ team: Team }>({ queryKey: ['team', id] }, (old) => (old ? { ...old, team: apply(old.team) } : old));
  }
  qc.setQueryData<{ leagues: League[]; teams: Team[] }>(['follows'], (old) => {
    if (!old) return old;
    const list = (old[kind] as (League | Team)[]).map(apply);
    // Ao deixar de seguir na tela "Seguindo", o item sai da lista.
    return { ...old, [kind]: patch.followed ? list : list.filter((x) => x.id !== id) };
  });
}

export function useFollowMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, followed, notifications }: { kind: FollowKind; id: number } & Patch) =>
      followed
        ? api<FollowState>(`/v1/follows/${kind}/${id}`, { method: 'PUT', body: { notifications } })
        : api<FollowState>(`/v1/follows/${kind}/${id}`, { method: 'DELETE' }),
    onMutate: ({ kind, id, followed, notifications }) => patchCaches(qc, kind, id, { followed, notifications }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['leagues'] });
      qc.invalidateQueries({ queryKey: ['teams'] });
      qc.invalidateQueries({ queryKey: ['league'] });
      qc.invalidateQueries({ queryKey: ['team'] });
      qc.invalidateQueries({ queryKey: ['follows'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
      qc.invalidateQueries({ queryKey: ['match'] });
    },
  });
}

/** Ações de seguir/notificar, com o pedido de permissão de push quando necessário. */
export function useFollowActions() {
  const mutation = useFollowMutation();
  return {
    pending: mutation.isPending,
    toggleFollow(kind: FollowKind, item: { id: number; followed: boolean }) {
      // Seguir não ativa notificações (regra 3); deixar de seguir remove tudo.
      mutation.mutate({ kind, id: item.id, followed: !item.followed, notifications: false });
    },
    async setNotifications(kind: FollowKind, item: { id: number }, enabled: boolean) {
      if (enabled) {
        const granted = await requestPushPermissionWithExplanation();
        if (!granted) return false;
      }
      mutation.mutate({ kind, id: item.id, followed: true, notifications: enabled });
      return true;
    },
  };
}

// ---------------------------------------------------------------------------
// Usuário e permissão
// ---------------------------------------------------------------------------

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<User>('/v1/me'), enabled: useReady() });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Pick<User, 'reminderOffsets' | 'resultNotifications'>>) =>
      api<User>('/v1/me', { method: 'PATCH', body: patch }),
    onMutate: (patch) => {
      qc.setQueryData<User>(['me'], (old) => (old ? { ...old, ...patch } : old));
    },
    onSuccess: (user) => qc.setQueryData(['me'], user),
    onError: () => qc.invalidateQueries({ queryKey: ['me'] }),
  });
}

/** Estado da permissão de push, atualizado quando o app volta ao primeiro plano. */
export function usePushPermission() {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const refresh = useCallback(() => {
    getPushPermission()
      .then(setPermission)
      .catch(() => setPermission('denied'));
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);
  return { permission, refresh };
}
