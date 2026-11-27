import { describe, expect, it } from 'vitest';
import { planSettlement, rentReversalsAtCheckout, rupees, shortNoticeDeduction, unservedNoticeDays } from '../src';

describe('§6.5 deposit settlement', () => {
  it('acceptance: ₹7,000 deposit, ₹1,500 dues and ₹500 damage → ₹5,000 refund', () => {
    const plan = planSettlement({
      depositHeldPaise: rupees(7000),
      balancePaise: rupees(1500),
      rentReversals: [],
      deductions: [{ kind: 'DAMAGE', note: 'Broken chair', amountPaise: rupees(500) }],
    });
    expect(plan).toMatchObject({
      pendingDuesPaise: rupees(1500),
      totalDeductionsPaise: rupees(500),
      depositAdjustPaise: rupees(2000),
      depositRefundPaise: rupees(5000),
      netRefundPaise: rupees(5000),
      remainingDuesPaise: 0,
    });
  });

  it('a negative result stays on the tenant as dues', () => {
    const plan = planSettlement({
      depositHeldPaise: rupees(3000),
      balancePaise: rupees(4000),
      rentReversals: [],
      deductions: [{ kind: 'OTHER', note: 'Cleaning', amountPaise: rupees(500) }],
    });
    expect(plan).toMatchObject({ depositAdjustPaise: rupees(3000), depositRefundPaise: 0, remainingDuesPaise: rupees(1500), netRefundPaise: -rupees(1500) });
  });

  it('advance credit settles deductions first and the rest is returned', () => {
    const plan = planSettlement({
      depositHeldPaise: rupees(7000),
      balancePaise: -rupees(2000),
      rentReversals: [],
      deductions: [{ kind: 'DAMAGE', note: 'Mirror', amountPaise: rupees(500) }],
    });
    expect(plan).toMatchObject({ depositAdjustPaise: 0, depositRefundPaise: rupees(7000), creditToReturnPaise: rupees(1500), netRefundPaise: rupees(8500) });
  });

  it('rent reversals reduce pending dues', () => {
    const plan = planSettlement({
      depositHeldPaise: rupees(7000),
      balancePaise: rupees(7000),
      rentReversals: [{ chargeId: 'next', amountPaise: rupees(7000), reason: 'NOT_STAYED' }],
      deductions: [],
    });
    expect(plan).toMatchObject({ pendingDuesPaise: 0, depositRefundPaise: rupees(7000) });
  });
});

describe('§6.4 notice and check-out', () => {
  const settings = { noticeDays: 30, shortNotice: 'DEDUCT' as const };

  it('no deduction when notice + period is served', () => {
    expect(unservedNoticeDays('2026-03-01', '2026-03-31', 30)).toBe(0);
    expect(shortNoticeDeduction('2026-03-01', '2026-04-05', rupees(6000), settings)).toEqual({ days: 0, amountPaise: 0 });
  });

  it('unserved days × monthly rent ÷ 30', () => {
    // earliest = 31 Mar; leaving 21 Mar → 10 days × 6000/30 = ₹2,000
    expect(shortNoticeDeduction('2026-03-01', '2026-03-21', rupees(6000), settings)).toEqual({ days: 10, amountPaise: rupees(2000) });
  });

  it('no notice at all → whole notice period unserved', () => {
    expect(shortNoticeDeduction(null, '2026-03-21', rupees(7000), settings)).toEqual({ days: 30, amountPaise: rupees(7000) });
  });

  it('"ignore" never deducts', () => {
    expect(shortNoticeDeduction(null, '2026-03-21', rupees(7000), { ...settings, shortNotice: 'IGNORE' }).amountPaise).toBe(0);
  });

  const charges = [
    { chargeId: 'cur', periodStart: '2026-03-12', periodEnd: '2026-04-11', netPaise: rupees(6000) }, // 31 days
    { chargeId: 'next', periodStart: '2026-04-12', periodEnd: '2026-05-11', netPaise: rupees(6000) },
  ];

  it('"no refund": keeps the current period, reverses a period not stayed', () => {
    expect(rentReversalsAtCheckout(charges, '2026-04-01', 'NO_REFUND')).toEqual([{ chargeId: 'next', amountPaise: rupees(6000), reason: 'NOT_STAYED' }]);
  });

  it('"prorate": reduces the last charge for unused days', () => {
    // unused = 2 Apr–11 Apr = 10 days of 31 → 6000 × 10 / 31 = 1935.48 → ₹1,935
    expect(rentReversalsAtCheckout(charges, '2026-04-01', 'PRORATE')).toEqual([
      { chargeId: 'cur', amountPaise: rupees(1935), reason: 'UNUSED_DAYS' },
      { chargeId: 'next', amountPaise: rupees(6000), reason: 'NOT_STAYED' },
    ]);
  });
});
