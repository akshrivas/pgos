import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from './api';
import { kv } from './storage';

/** Reads come from the persisted cache first (FSD §3 Offline, §9 Today under 1.5 s from cache). */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 7 * 24 * 60 * 60 * 1000,
      retry: (count, error) => !(error instanceof ApiClientError && error.status >= 400 && error.status < 500) && count < 2,
    },
    // Writes always run: payments and expenses made offline go to the outbox (lib/outbox.ts)
    // instead of hanging as paused mutations.
    mutations: { networkMode: 'always' },
  },
});

export const queryPersister = createAsyncStoragePersister({
  storage: {
    getItem: async (key) => kv.getItem(key),
    setItem: async (key, value) => kv.setItem(key, value),
    removeItem: async (key) => kv.removeItem(key),
  },
  key: 'pgos.queryCache',
  throttleTime: 1000,
});
