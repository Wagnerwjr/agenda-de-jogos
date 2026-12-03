import { useQueryClient } from '@tanstack/react-query';
import { getCalendars } from 'expo-localization';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { api, ApiError, setAuthToken, setUnauthorizedHandler } from '@/api/client';
import type { User } from '@/api/types';
import { storage } from '@/lib/storage';

const TOKEN_KEY = 'auth_token';

type SessionStatus = 'loading' | 'ready' | 'error';

interface SessionValue {
  status: SessionStatus;
  error: string | null;
  retry: () => void;
}

const SessionContext = createContext<SessionValue>({ status: 'loading', error: null, retry: () => {} });

export const deviceTimeZone = () => getCalendars()[0]?.timeZone ?? 'America/Sao_Paulo';

async function createAnonymousUser() {
  const res = await api<{ token: string; user: User }>('/v1/auth/anonymous', {
    method: 'POST',
    body: { timezone: deviceTimeZone() },
    auth: false,
  });
  await storage.set(TOKEN_KEY, res.token);
  setAuthToken(res.token);
  return res.user;
}

/**
 * Garante uma sessão válida. Retorna o usuário, ou null quando está offline mas já existe sessão
 * salva (o app abre e cada tela mostra o estado offline).
 */
async function bootstrapSession(): Promise<User | null> {
  const token = await storage.get(TOKEN_KEY);
  let user: User;
  if (token) {
    setAuthToken(token);
    try {
      user = await api<User>('/v1/me');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) user = await createAnonymousUser();
      else if (err instanceof ApiError && err.isNetwork) return null;
      else throw err;
    }
  } else {
    user = await createAnonymousUser();
  }
  // Mantém o fuso horário do usuário atualizado (usado no texto das notificações).
  const tz = deviceTimeZone();
  if (user.timezone !== tz) user = await api<User>('/v1/me', { method: 'PATCH', body: { timezone: tz } });
  return user;
}

/**
 * Sessão anônima: na primeira abertura o app cria um usuário no backend e guarda o token.
 * Não exige cadastro; login com conta pode ser adicionado depois.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const recreating = useRef(false);

  const start = useCallback(
    () =>
      bootstrapSession().then(
        (user) => {
          if (user) queryClient.setQueryData(['me'], user);
          setStatus('ready');
        },
        (err: Error) => {
          setError(err.message);
          setStatus('error');
        },
      ),
    [queryClient],
  );

  useEffect(() => {
    start();
    // Token rejeitado (ex.: banco do servidor foi recriado): cria nova sessão.
    setUnauthorizedHandler(() => {
      if (recreating.current) return;
      recreating.current = true;
      storage
        .remove(TOKEN_KEY)
        .then(() => start())
        .then(() => queryClient.invalidateQueries())
        .finally(() => {
          recreating.current = false;
        });
    });
  }, [start, queryClient]);

  const retry = useCallback(() => {
    setStatus('loading');
    setError(null);
    start();
  }, [start]);

  return <SessionContext.Provider value={{ status, error, retry }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
