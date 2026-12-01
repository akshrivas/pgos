/**
 * Offline queue for payments and expenses (FSD §3 Offline, §9 Weak network).
 * Each entry keeps the Idempotency-Key it was first sent with, so however
 * many times it is retried the server records it once. Pure logic: storage
 * and the network are injected, so this file has no React Native imports.
 */

export type OutboxKind = 'payment' | 'expense';

export interface OutboxEntry {
  key: string; // Idempotency-Key, also the client_uuid
  /** The organisation it belongs to: only sent while that organisation is signed in. */
  orgId: string;
  kind: OutboxKind;
  path: '/payments' | '/expenses';
  body: Record<string, unknown>;
  label: string; // shown in the banner: tenant name or category
  amountPaise: number;
  createdAt: string;
  attempts: number;
  /** Set when the server refused it (validation, permission): kept for the user to see, not retried. */
  failed?: { code: string; message: string };
}

export interface OutboxStore {
  read(): OutboxEntry[];
  write(entries: OutboxEntry[]): void;
}

export type SendResult = { ok: true } | { ok: false; network: true } | { ok: false; network: false; code: string; message: string };

export type Sender = (entry: OutboxEntry) => Promise<SendResult>;

export function enqueue(store: OutboxStore, entry: Omit<OutboxEntry, 'attempts' | 'createdAt'>, now = new Date()): OutboxEntry {
  const entries = store.read();
  if (entries.some((e) => e.key === entry.key)) return entries.find((e) => e.key === entry.key)!;
  const full: OutboxEntry = { ...entry, attempts: 0, createdAt: now.toISOString() };
  store.write([...entries, full]);
  return full;
}

export function discard(store: OutboxStore, key: string): void {
  store.write(store.read().filter((e) => e.key !== key));
}

export interface FlushResult {
  sent: number;
  failed: number;
  remaining: number;
  offline: boolean;
}

/**
 * Send pending entries oldest first. Stops at the first network error (still
 * offline); a server refusal marks that entry failed and moves on. A
 * DUPLICATE_REQUEST style answer means it was already recorded: treated as sent.
 */
export async function flush(store: OutboxStore, send: Sender, orgId: string | null): Promise<FlushResult> {
  let sent = 0;
  let failed = 0;
  let offline = false;
  for (const entry of store.read().filter((e) => !e.failed && e.orgId === orgId)) {
    const result = await send(entry);
    if (result.ok) {
      discard(store, entry.key);
      sent++;
      continue;
    }
    if (result.network) {
      store.write(store.read().map((e) => (e.key === entry.key ? { ...e, attempts: e.attempts + 1 } : e)));
      offline = true;
      break;
    }
    store.write(store.read().map((e) => (e.key === entry.key ? { ...e, attempts: e.attempts + 1, failed: { code: result.code, message: result.message } } : e)));
    failed++;
  }
  return { sent, failed, remaining: store.read().filter((e) => !e.failed && e.orgId === orgId).length, offline };
}
