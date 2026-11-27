import { MMKV } from 'react-native-mmkv';

/** Fast key-value storage for the query cache and UI state (FSD §3: MMKV). Not for secrets. */
export const storage = new MMKV({ id: 'pgos' });

/** Adapter for TanStack's async persister and Zustand's persist middleware. */
export const kv = {
  getItem: (key: string): string | null => storage.getString(key) ?? null,
  setItem: (key: string, value: string): void => storage.set(key, value),
  removeItem: (key: string): void => storage.delete(key),
};
