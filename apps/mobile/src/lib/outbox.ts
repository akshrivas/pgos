import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { api, ApiClientError } from './api';
import { discard as discardCore, enqueue as enqueueCore, flush, type OutboxEntry, type OutboxStore, type SendResult } from './outbox-core';
import { queryClient } from './query';
import { storage } from './storage';
import { useAuth } from '../state/auth';

const KEY = 'pgos.outbox';

const store: OutboxStore = {
  read: () => {
    try {
      return JSON.parse(storage.getString(KEY) ?? '[]') as OutboxEntry[];
    } catch {
      return [];
    }
  },
  write: (entries) => {
    storage.set(KEY, JSON.stringify(entries));
    useOutbox.setState({ entries });
  },
};

interface OutboxState {
  entries: OutboxEntry[];
  syncing: boolean;
}

export const useOutbox = create<OutboxState>(() => ({ entries: store.read(), syncing: false }));

const send = async (entry: OutboxEntry): Promise<SendResult> => {
  try {
    await api(entry.path, { method: 'POST', body: entry.body, idempotencyKey: entry.key });
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiClientError && e.code !== 'NETWORK' && e.status !== 401 && e.status < 500) {
      return { ok: false, network: false, code: e.code, message: e.message };
    }
    // Network down, server error or session to refresh: keep it and try again later.
    return { ok: false, network: true };
  }
};

/** Queue an entry that could not be sent (FSD §3 Offline). */
export function enqueue(entry: Omit<OutboxEntry, 'attempts' | 'createdAt'>): void {
  enqueueCore(store, entry);
}

export function discard(key: string): void {
  discardCore(store, key);
}

let running: Promise<void> | null = null;

/** Send what is queued; safe to call often. */
export function syncOutbox(): Promise<void> {
  if (running) return running;
  const orgId = useAuth.getState().currentOrgId;
  if (!orgId || !store.read().some((e) => !e.failed && e.orgId === orgId)) return Promise.resolve();
  useOutbox.setState({ syncing: true });
  running = flush(store, send, orgId)
    .then(async (r) => {
      if (r.sent) await queryClient.invalidateQueries();
    })
    .finally(() => {
      running = null;
      useOutbox.setState({ syncing: false });
    });
  return running;
}

let started = false;

/** Sync when the network comes back, when the app returns to the foreground, and every 30 s while entries wait. */
export function startOutbox(): void {
  if (started) return;
  started = true;
  NetInfo.addEventListener((s) => {
    if (s.isConnected) void syncOutbox();
  });
  AppState.addEventListener('change', (s) => {
    if (s === 'active') void syncOutbox();
  });
  setInterval(() => void syncOutbox(), 30_000);
  void syncOutbox();
}

/** True when an error means "no connection", so the entry should be queued instead of shown as an error. */
export function isOffline(e: unknown): boolean {
  return e instanceof ApiClientError && e.code === 'NETWORK';
}
