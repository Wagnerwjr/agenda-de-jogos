import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * URL do backend:
 *  1. EXPO_PUBLIC_API_URL (defina no .env para produção ou para um servidor remoto);
 *  2. em desenvolvimento, o mesmo IP da máquina que roda o Metro (funciona em celular físico na mesma rede);
 *  3. emulador Android: 10.0.2.2 aponta para o localhost do computador.
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:3333`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:3333' : 'http://localhost:3333';
}

export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
  /** Sem resposta do servidor (sem internet, servidor fora do ar). */
  get isNetwork() {
    return this.status === 0;
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export async function api<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.auth !== false && authToken) headers.Authorization = `Bearer ${authToken}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, 'Não foi possível conectar ao servidor.');
  } finally {
    clearTimeout(timeout);
  }

  if (res.status === 401 && init.auth !== false) onUnauthorized?.();
  if (!res.ok) {
    let message = `Erro ${res.status}`;
    try {
      message = ((await res.json()) as { error?: string }).error ?? message;
    } catch {}
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}
