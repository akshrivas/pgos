import type { TFunction } from 'i18next';
import { ApiClientError } from './api';

/** Error messages are translated in the app from the code, not taken from the API (FSD §8). */
export function errorMessage(t: TFunction, error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'NETWORK') return t('errors.network');
    const details = (error.details ?? {}) as Record<string, unknown>;
    const vars: Record<string, string> = {};
    for (const [k, v] of Object.entries(details)) vars[k] = Array.isArray(v) ? v.join(', ') : String(v);
    const key = `errors.${error.code}`;
    const text = t(key, vars);
    return text === key ? t('errors.generic') : text;
  }
  return t('errors.generic');
}

/** Zod issue messages are codes like PHONE_INVALID; translate them when we have a string. */
export function fieldError(t: TFunction, message: string | undefined): string | undefined {
  if (!message) return undefined;
  const key = `errors.${message}`;
  const text = t(key);
  return text === key ? t('errors.VALIDATION_FAILED') : text;
}
