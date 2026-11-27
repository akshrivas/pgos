import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROPERTY_SETTINGS,
  firstPeriod,
  nextPeriod,
  periodsToGenerate,
  planFirstCharge,
  rentForPeriod,
  rupees,
  type PropertySettings,
} from '../src';

const anniversary: PropertySettings = DEFAULT_PROPERTY_SETTINGS;
const fixedDay1: PropertySettings = { ...DEFAULT_PROPERTY_SETTINGS, billingCycle: { type: 'FIXED_DAY', day: 1 } };

describe('FR-4.2 first charge at check-in', () => {
  it('acceptance: 12 March check-in at ₹7,000 → ₹7,000 for 12 March–11 April', () => {
    const plan = planFirstCharge('2026-03-12', rupees(7000), anniversary);
    expect(plan).toMatchObject({ start: '2026-03-12', end: '2026-04-11', dueDate: '2026-03-12', amountPaise: rupees(7000), anchorDay: 12 });
  });

  it('acceptance: fixed day-1 cycle, 20 March check-in → ₹2,710 (7,000 × 12 ÷ 31)', () => {
    const plan = planFirstCharge('2026-03-20', rupees(7000), fixedDay1);
    expect(plan).toMatchObject({ start: '2026-03-20', end: '2026-03-31', amountPaise: rupees(2710), anchorDay: 1 });
  });

  it('fixed day cycle with "full month" bills the whole rent for the short first period', () => {
    const plan = planFirstCharge('2026-03-20', rupees(7000), { ...fixedDay1, firstMonthFixedDay: 'FULL' });
    expect(plan.amountPaise).toBe(rupees(7000));
  });

  it('fixed day cycle: check-in on the billing day is a full period', () => {
    const plan = planFirstCharge('2026-03-01', rupees(7000), fixedDay1);
    expect(plan).toMatchObject({ start: '2026-03-01', end: '2026-03-31', amountPaise: rupees(7000) });
  });

  it('fixed day 5, check-in on 3rd: period up to the 4th, prorated by days in check-in month', () => {
    const plan = planFirstCharge('2026-04-03', rupees(6000), { ...fixedDay1, billingCycle: { type: 'FIXED_DAY', day: 5 } });
    expect(plan).toMatchObject({ start: '2026-04-03', end: '2026-04-04', amountPaise: rupees(400) }); // 6000 × 2 ÷ 30
  });

  it('due date = period start + N days', () => {
    expect(planFirstCharge('2026-03-12', rupees(7000), { ...anniversary, dueDays: 5 }).dueDate).toBe('2026-03-17');
  });
});

describe('§6.1 anniversary periods', () => {
  it('12 March → 12 Mar–11 Apr, 12 Apr–11 May', () => {
    const p1 = firstPeriod('2026-03-12', 12);
    const p2 = nextPeriod(p1, 12);
    expect(p1).toEqual({ start: '2026-03-12', end: '2026-04-11' });
    expect(p2).toEqual({ start: '2026-04-12', end: '2026-05-11' });
  });

  it('31st check-in falls on the last day of shorter months and returns to the 31st', () => {
    let p = firstPeriod('2026-01-31', 31);
    const seen = [p];
    for (let i = 0; i < 3; i++) seen.push((p = nextPeriod(p, 31)));
    expect(seen).toEqual([
      { start: '2026-01-31', end: '2026-02-27' },
      { start: '2026-02-28', end: '2026-03-30' },
      { start: '2026-03-31', end: '2026-04-29' },
      { start: '2026-04-30', end: '2026-05-30' },
    ]);
  });

  it('29 Jan in a leap year', () => {
    const p1 = firstPeriod('2028-01-29', 29);
    expect(p1).toEqual({ start: '2028-01-29', end: '2028-02-28' });
    expect(nextPeriod(p1, 29)).toEqual({ start: '2028-02-29', end: '2028-03-28' });
  });

  it('fixed-day periods after the first run from billing day to the day before the next', () => {
    const p1 = firstPeriod('2026-03-20', 1);
    expect(nextPeriod(p1, 1)).toEqual({ start: '2026-04-01', end: '2026-04-30' });
  });
});

describe('FR-4.1 / FR-4.5 daily generation', () => {
  const schedule = { checkInDate: '2026-03-12', anchorDay: 12 };
  const first = { start: '2026-03-12', end: '2026-04-11' };

  it('creates the next charge when its billing date is within 3 days', () => {
    expect(periodsToGenerate(schedule, first, '2026-04-08')).toEqual([]);
    expect(periodsToGenerate(schedule, first, '2026-04-09')).toEqual([{ start: '2026-04-12', end: '2026-05-11' }]);
  });

  it('is idempotent: once the period is charged nothing new is due', () => {
    expect(periodsToGenerate(schedule, { start: '2026-04-12', end: '2026-05-11' }, '2026-04-09')).toEqual([]);
  });

  it('catches up missed periods', () => {
    expect(periodsToGenerate(schedule, first, '2026-06-08').map((p) => p.start)).toEqual(['2026-04-12', '2026-05-12']);
  });

  it('stops at the expected checkout date', () => {
    expect(periodsToGenerate({ ...schedule, billUntil: '2026-04-11' }, first, '2026-04-10')).toEqual([]);
  });
});

describe('FR-3.5 / FR-3.6 rent segments', () => {
  const period = { start: '2026-04-12', end: '2026-05-11' }; // 30 days

  it('uses the single rent covering the whole period', () => {
    expect(rentForPeriod([{ start: '2026-03-12', end: null, rentPaise: rupees(7000) }], period)).toBe(rupees(7000));
  });

  it('a rent change effective from the period start applies to the whole period', () => {
    const segments = [
      { start: '2026-03-12', end: '2026-04-11', rentPaise: rupees(7000) },
      { start: '2026-04-12', end: null, rentPaise: rupees(7500) },
    ];
    expect(rentForPeriod(segments, period)).toBe(rupees(7500));
  });

  it('a bed transfer mid-period charges each part by its days', () => {
    // 12 Apr–21 Apr (10 days) at 7000, 22 Apr–11 May (20 days) at 8500 → (70000 + 170000) / 30 = 8000
    const segments = [
      { start: '2026-03-12', end: '2026-04-21', rentPaise: rupees(7000) },
      { start: '2026-04-22', end: null, rentPaise: rupees(8500) },
    ];
    expect(rentForPeriod(segments, period)).toBe(rupees(8000));
  });
});
