import type { ApiErrorBody, ErrorCode } from '@pgos/shared';

/** Base URL of the API. Set EXPO_PUBLIC_API_URL; Android emulators reach the host at 10.0.2.2. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/** Public Terms / Privacy pages, served by the API outside /v1. */
/** Customer website (public listings). Unset until the site has its own address. */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '') || null;
export const legalUrl = (doc: 'terms' | 'privacy') => `${API_URL}/${doc}`;

export class ApiClientError extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface ApiHooks {
  getAccessToken: () => string | null;
  /** Called once on 401; returns a fresh access token or null (then the user is signed out). */
  refresh: () => Promise<string | null>;
}

let hooks: ApiHooks = { getAccessToken: () => null, refresh: async () => null };

export function configureApi(next: ApiHooks): void {
  hooks = next;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Client-generated UUID for money and stay creates (FSD §3 Idempotency). */
  idempotencyKey?: string;
  auth?: boolean;
  token?: string;
  /** Send a file (a photo) as the body instead of JSON. */
  raw?: { data: Blob; type: string };
}

async function send(path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.raw) headers['Content-Type'] = opts.raw.type;
  else if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  try {
    return await fetch(`${API_URL}/v1${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.raw ? opts.raw.data : opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiClientError('NETWORK', 'Network request failed', 0);
  }
}

/** JSON request to /v1 with the { code, message, details } error shape (FSD §8). */
export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const useAuth = opts.auth ?? true;
  let token = opts.token ?? (useAuth ? hooks.getAccessToken() : null);
  let res = await send(path, opts, token);

  if (res.status === 401 && useAuth && !opts.token) {
    token = await hooks.refresh();
    if (token) res = await send(path, opts, token);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data: unknown = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const body = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiClientError(body.code ?? 'INTERNAL', body.message ?? res.statusText, res.status, body.details);
  }
  return data as T;
}
