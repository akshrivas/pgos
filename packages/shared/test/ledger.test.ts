import { describe, expect, it } from 'vitest';
import { replayLedger, rupees, tenantBalance, depositBalance, type LedgerCharge, type LedgerPayment } from '../src';

const rent = (id: string, dueDate: string, amount: number, extra: Partial<LedgerCharge> = {}): LedgerCharge => ({
  id,
  kind: 'RENT',
  dueDate,
  amountPaise: rupees(amount),
  ...extra,
});
const pay = (id: string, amount: number, at: string, extra: Partial<LedgerPayment> = {}): LedgerPayment => ({
  id,
  amountPaise: rupees(amount),
  purpose: 'DUES',
  receivedAt: at,
  ...extra,
});

describe('FR-5.2 / §6.2 payment allocation', () => {
  it('acceptance: ₹4,000 against ₹7,000 shows ₹3,000 due; next ₹5,000 clears it and leaves ₹2,000 credit', () => {
    const charges = [rent('c1', '2026-03-12', 7000)];
    const after1 = replayLedger(charges, [pay('p1', 4000, '2026-03-12T10:00:00Z')], '2026-03-13');
    expect(after1.duesPaise).toBe(rupees(3000));
    expect(after1.balancePaise).toBe(rupees(3000));
    expect(after1.charges[0]!.status).toBe('PARTIAL');

    const after2 = replayLedger(charges, [pay('p1', 4000, '2026-03-12T10:00:00Z'), pay('p2', 5000, '2026-03-20T10:00:00Z')], '2026-03-20');
    expect(after2.duesPaise).toBe(0);
    expect(after2.creditPaise).toBe(rupees(2000));
    expect(after2.balancePaise).toBe(-rupees(2000));
    expect(after2.charges[0]!.status).toBe('PAID');
    expect(after2.allocations).toEqual([
      { paymentId: 'p1', chargeId: 'c1', amountPaise: rupees(4000) },
      { paymentId: 'p2', chargeId: 'c1', amountPaise: rupees(3000) },
    ]);
  });

  it('FR-5.3 advance credit settles the next charge when it is created', () => {
    const charges = [rent('c1', '2026-03-12', 7000), rent('c2', '2026-04-12', 7000)];
    const state = replayLedger(charges, [pay('p1', 4000, '2026-03-12'), pay('p2', 5000, '2026-03-20')], '2026-04-12');
    expect(state.charges.map((c) => [c.id, c.outstandingPaise, c.status])).toEqual([
      ['c1', 0, 'PAID'],
      ['c2', rupees(5000), 'PARTIAL'],
    ]);
    expect(state.allocations).toContainEqual({ paymentId: 'p2', chargeId: 'c2', amountPaise: rupees(2000) });
  });

  it('settles the oldest due date first, and RENT before other kinds on the same date', () => {
    const charges: LedgerCharge[] = [
      { id: 'late', kind: 'LATE_FEE', dueDate: '2026-03-12', amountPaise: rupees(100) },
      { id: 'elec', kind: 'ELECTRICITY', dueDate: '2026-03-12', amountPaise: rupees(500) },
      rent('april', '2026-04-12', 7000),
      rent('march', '2026-03-12', 7000),
    ];
    const state = replayLedger(charges, [pay('p', 7300, '2026-04-12')], '2026-04-13');
    const byId = Object.fromEntries(state.charges.map((c) => [c.id, c]));
    expect(byId.march!.status).toBe('PAID');
    expect(byId.elec!.status).toBe('PARTIAL');
    expect(byId.elec!.outstandingPaise).toBe(rupees(200));
    expect(byId.late!.status).toBe('OVERDUE');
    expect(byId.april!.status).toBe('OVERDUE');
    expect(state.oldestDueDate).toBe('2026-03-12');
    expect(state.overduePaise).toBe(rupees(7300));
  });

  it('DUE before the due date, OVERDUE after', () => {
    const charges = [rent('c1', '2026-04-12', 7000)];
    expect(replayLedger(charges, [], '2026-04-10').charges[0]!.status).toBe('DUE');
    expect(replayLedger(charges, [], '2026-04-12').charges[0]!.status).toBe('DUE');
    expect(replayLedger(charges, [], '2026-04-13').charges[0]!.status).toBe('OVERDUE');
  });

  it('FR-5.7 a reversed payment no longer settles anything', () => {
    const charges = [rent('c1', '2026-03-12', 7000)];
    const payments = [pay('p1', 7000, '2026-03-12'), pay('p1r', -7000, '2026-03-13', { reversesPaymentId: 'p1' })];
    const state = replayLedger(charges, payments, '2026-03-14');
    expect(state.duesPaise).toBe(rupees(7000));
    expect(state.allocations).toEqual([]);
  });

  it('§6.6 a reversed charge is no longer owed; a partial reversal reduces it', () => {
    const charges = [
      rent('c1', '2026-03-12', 7000),
      rent('c1r', '2026-03-12', -7000, { reversesChargeId: 'c1' }),
      rent('c2', '2026-04-12', 7000),
      rent('c2r', '2026-04-12', -2000, { reversesChargeId: 'c2' }),
    ];
    const state = replayLedger(charges, [], '2026-04-12');
    expect(state.charges.find((c) => c.id === 'c1')).toMatchObject({ reversed: true, status: 'PAID', outstandingPaise: 0 });
    expect(state.charges.find((c) => c.id === 'c2')).toMatchObject({ netPaise: rupees(5000), outstandingPaise: rupees(5000) });
    expect(state.balancePaise).toBe(rupees(5000));
  });

  it('DISCOUNT is negative and reduces what is owed', () => {
    const charges: LedgerCharge[] = [rent('c1', '2026-03-12', 7000), { id: 'd', kind: 'DISCOUNT', dueDate: '2026-03-12', amountPaise: -rupees(500) }];
    const state = replayLedger(charges, [pay('p', 6500, '2026-03-12')], '2026-03-12');
    expect(state.duesPaise).toBe(0);
    expect(state.balancePaise).toBe(0);
    expect(state.charges.find((c) => c.id === 'c1')!.status).toBe('PAID');
  });

  it('FR-6.2 / acceptance: deposits never count as dues payments', () => {
    const charges = [rent('c1', '2026-03-12', 7000)];
    const state = replayLedger(charges, [pay('dep', 7000, '2026-03-12', { purpose: 'DEPOSIT' })], '2026-03-12');
    expect(state.duesPaise).toBe(rupees(7000));
    expect(state.creditPaise).toBe(0);
  });

  it('balance always equals Σ charges − Σ DUES payments (nightly check, FSD §9)', () => {
    const charges = [rent('c1', '2026-03-12', 7000), rent('c2', '2026-04-12', 7000)];
    const payments = [pay('p1', 4000, '2026-03-12'), pay('p2', 1500, '2026-03-30'), pay('dep', 7000, '2026-03-12', { purpose: 'DEPOSIT' })];
    const state = replayLedger(charges, payments, '2026-04-20');
    expect(state.balancePaise).toBe(tenantBalance(charges, payments));
    expect(state.balancePaise).toBe(state.duesPaise - state.creditPaise);
  });

  it('deposit balance = collected − deducted − refunded', () => {
    expect(
      depositBalance([
        { type: 'COLLECTED', amountPaise: rupees(7000) },
        { type: 'DEDUCTED', amountPaise: rupees(2000) },
        { type: 'REFUNDED', amountPaise: rupees(5000) },
      ]),
    ).toBe(0);
  });
});
