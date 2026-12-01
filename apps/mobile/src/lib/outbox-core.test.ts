import { describe, expect, it } from 'vitest';
import { discard, enqueue, flush, type OutboxEntry, type OutboxStore, type SendResult } from './outbox-core';

function memoryStore(): OutboxStore & { entries: OutboxEntry[] } {
  const s = { entries: [] as OutboxEntry[], read: () => s.entries, write: (e: OutboxEntry[]) => void (s.entries = e) };
  return s;
}
const payment = (key: string, orgId = 'org1') => ({ key, orgId, kind: 'payment' as const, path: '/payments' as const, body: { amountPaise: 400000 }, label: 'Ravi', amountPaise: 400000 });

describe('acceptance: a payment saved in airplane mode syncs once when the network returns', () => {
  it('keeps the entry while offline and sends it once when back online, with the same key', async () => {
    const store = memoryStore();
    enqueue(store, payment('k1'));
    enqueue(store, payment('k1')); // a double tap does not queue twice
    expect(store.entries).toHaveLength(1);

    let online = false;
    const seen: string[] = [];
    const send = async (e: OutboxEntry): Promise<SendResult> => {
      if (!online) return { ok: false, network: true };
      seen.push(e.key);
      return { ok: true };
    };
    expect(await flush(store, send, 'org1')).toMatchObject({ sent: 0, offline: true, remaining: 1 });
    expect(store.entries[0]!.attempts).toBe(1);

    online = true;
    expect(await flush(store, send, 'org1')).toMatchObject({ sent: 1, remaining: 0, offline: false });
    expect(await flush(store, send, 'org1')).toMatchObject({ sent: 0, remaining: 0 });
    expect(seen).toEqual(['k1']);
  });

  it('sends oldest first and stops at the first network error', async () => {
    const store = memoryStore();
    enqueue(store, payment('a'));
    enqueue(store, payment('b'));
    const order: string[] = [];
    let calls = 0;
    await flush(
      store,
      async (e) => {
        order.push(e.key);
        return ++calls === 1 ? { ok: true } : { ok: false, network: true };
      },
      'org1',
    );
    expect(order).toEqual(['a', 'b']);
    expect(store.entries.map((e) => e.key)).toEqual(['b']);
  });

  it('a server refusal is kept as failed and not retried; the user can discard it', async () => {
    const store = memoryStore();
    enqueue(store, payment('x'));
    enqueue(store, payment('y'));
    const r = await flush(store, async (e) => (e.key === 'x' ? { ok: false, network: false, code: 'STAY_NOT_ACTIVE', message: 'closed' } : { ok: true }), 'org1');
    expect(r).toMatchObject({ sent: 1, failed: 1, remaining: 0 });
    expect(store.entries[0]).toMatchObject({ key: 'x', failed: { code: 'STAY_NOT_ACTIVE' } });
    let retried = false;
    await flush(
      store,
      async () => {
        retried = true;
        return { ok: true };
      },
      'org1',
    );
    expect(retried).toBe(false);
    discard(store, 'x');
    expect(store.entries).toEqual([]);
  });

  it('never sends an entry while another organisation is signed in', async () => {
    const store = memoryStore();
    enqueue(store, payment('mine', 'org1'));
    enqueue(store, payment('theirs', 'org2'));
    const seen: string[] = [];
    const r = await flush(store, async (e) => {
      seen.push(e.key);
      return { ok: true };
    }, 'org1');
    expect(seen).toEqual(['mine']);
    expect(r.remaining).toBe(0);
    expect(store.entries.map((e) => e.key)).toEqual(['theirs']);
  });
});
