import { describe, expect, it } from 'vitest';
import { planLateFee, rupees, type LateFeeInput } from '../src';

const base: LateFeeInput = {
  rule: { type: 'FLAT', amountPaise: rupees(200) },
  graceDays: 5,
  rentDueDate: '2026-03-12',
  rentOutstandingPaise: rupees(7000),
  existing: null,
  today: '2026-03-18',
};

describe('FR-4.3 / §6.3 late fee', () => {
  it('is not created within due date + grace days', () => {
    expect(planLateFee({ ...base, today: '2026-03-17' })).toEqual({ type: 'NONE' });
  });

  it('flat once: created the day after grace ends, never twice', () => {
    expect(planLateFee(base)).toEqual({ type: 'CREATE', amountPaise: rupees(200) });
    expect(planLateFee({ ...base, existing: { chargeId: 'lf', amountPaise: rupees(200) }, today: '2026-03-25' })).toEqual({ type: 'NONE' });
  });

  it('is off by default and skipped when the rent is paid', () => {
    expect(planLateFee({ ...base, rule: { type: 'OFF' } })).toEqual({ type: 'NONE' });
    expect(planLateFee({ ...base, rentOutstandingPaise: 0 })).toEqual({ type: 'NONE' });
  });

  it('per day: reversed and re-created daily until the cap', () => {
    const rule = { type: 'PER_DAY' as const, perDayPaise: rupees(50), capPaise: rupees(300) };
    expect(planLateFee({ ...base, rule })).toEqual({ type: 'CREATE', amountPaise: rupees(50) });
    expect(planLateFee({ ...base, rule, today: '2026-03-20', existing: { chargeId: 'lf1', amountPaise: rupees(50) } })).toEqual({
      type: 'REPLACE',
      reverseChargeId: 'lf1',
      amountPaise: rupees(150),
    });
    expect(planLateFee({ ...base, rule, today: '2026-04-30', existing: { chargeId: 'lf2', amountPaise: rupees(300) } })).toEqual({ type: 'NONE' });
    // Re-running the same day is a no-op.
    expect(planLateFee({ ...base, rule, today: '2026-03-20', existing: { chargeId: 'lf3', amountPaise: rupees(150) } })).toEqual({ type: 'NONE' });
  });

  it('a waived fee is never re-created', () => {
    expect(planLateFee({ ...base, waived: true })).toEqual({ type: 'NONE' });
  });
});
