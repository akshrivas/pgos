import { describe, expect, it } from 'vitest';
import {
  messActiveOn,
  messBalance,
  messCounts,
  messMealsFor,
  messMemberCreateSchema,
  messMenuText,
  messPeriodsToBill,
  messPlanSchema,
  messReceiptNo,
  messReceiptPrefix,
  messReceiptText,
  messReminderText,
  packRemaining,
  type MessMemberDay,
} from '../src';

const monthly = (over: Partial<MessMemberDay> = {}): MessMemberDay => ({ kind: 'MONTHLY', meals: ['LUNCH', 'DINNER'], startDate: '2026-12-01', endDate: null, leave: [], ...over });

describe('MS-1 plans', () => {
  it('orders meals and drops the card size on a monthly plan', () => {
    const p = messPlanSchema.parse({ name: 'Two meals', kind: 'MONTHLY', pricePaise: 340000, meals: ['DINNER', 'LUNCH'], mealCount: 30 });
    expect(p.meals).toEqual(['LUNCH', 'DINNER']);
    expect(p.mealCount).toBeNull();
  });
  it('needs a meal count for a card and at least one meal', () => {
    expect(messPlanSchema.safeParse({ name: 'Card', kind: 'PACK', pricePaise: 300000, meals: ['LUNCH'] }).success).toBe(false);
    expect(messPlanSchema.safeParse({ name: 'Card', kind: 'PACK', pricePaise: 300000, meals: [], mealCount: 30 }).success).toBe(false);
    expect(messPlanSchema.parse({ name: 'Card', kind: 'PACK', pricePaise: 300000, meals: ['LUNCH', 'DINNER'], mealCount: 30 }).mealCount).toBe(30);
  });
  it('normalises member phones and blanks', () => {
    const m = messMemberCreateSchema.parse({ name: 'Rohit', phone: '98765 43210', guardianPhone: '', planId: '7f1c3c4e-2b1a-4c8e-9a43-1d2e3f4a5b6c', startDate: '2026-12-01' });
    expect(m.phone).toBe('+919876543210');
    expect(m.guardianPhone).toBeNull();
    expect(m.pricePaise).toBeNull();
  });
});

describe('MS-2 cooking count', () => {
  it('counts plan meals minus leave, only between start and stop', () => {
    const members = [
      monthly(),
      monthly({ leave: ['DINNER'] }),
      monthly({ meals: ['LUNCH'] }),
      monthly({ startDate: '2026-12-20' }),
      monthly({ endDate: '2026-12-10' }),
    ];
    expect(messCounts(members, '2026-12-11')).toEqual({ BREAKFAST: 0, LUNCH: 3, DINNER: 1 });
    expect(messCounts(members, '2026-12-10')).toEqual({ BREAKFAST: 0, LUNCH: 4, DINNER: 2 });
  });
  it('a finished card eats nothing', () => {
    expect(messMealsFor(monthly({ kind: 'PACK', remaining: 0 }), '2026-12-11')).toEqual([]);
    expect(messMealsFor(monthly({ kind: 'PACK', remaining: 3 }), '2026-12-11')).toEqual(['LUNCH', 'DINNER']);
    expect(packRemaining(30, 31)).toBe(0);
  });
  it('the stop date is the last day served', () => {
    expect(messActiveOn({ startDate: '2026-12-01', endDate: '2026-12-31' }, '2026-12-31')).toBe(true);
    expect(messActiveOn({ startDate: '2026-12-01', endDate: '2026-12-31' }, '2027-01-01')).toBe(false);
  });
});

describe('MS-3 monthly bills', () => {
  it('bills each month on its first day, catching up missed days', () => {
    expect(messPeriodsToBill('2026-12-05', null, null, '2026-12-04')).toEqual([]);
    expect(messPeriodsToBill('2026-12-05', null, null, '2026-12-05')).toEqual([{ start: '2026-12-05', end: '2027-01-04' }]);
    expect(messPeriodsToBill('2026-11-05', null, { start: '2026-11-05', end: '2026-12-04' }, '2027-01-06')).toEqual([
      { start: '2026-12-05', end: '2027-01-04' },
      { start: '2027-01-05', end: '2027-02-04' },
    ]);
  });
  it('clamps the 31st and stops after the stop date', () => {
    expect(messPeriodsToBill('2027-01-31', null, { start: '2027-01-31', end: '2027-02-27' }, '2027-03-01')).toEqual([{ start: '2027-02-28', end: '2027-03-30' }]);
    expect(messPeriodsToBill('2026-11-05', '2026-12-04', { start: '2026-11-05', end: '2026-12-04' }, '2027-01-06')).toEqual([]);
  });
});

describe('MS-4 money and messages', () => {
  it('balance is charges minus payments, reversals included', () => {
    expect(messBalance([{ amountPaise: 340000 }, { amountPaise: 5000 }], [{ amountPaise: 200000 }, { amountPaise: 200000 }, { amountPaise: -200000 }])).toBe(145000);
  });
  it('receipt numbers', () => {
    expect(messReceiptPrefix('Sharma Bhojnalaya')).toBe('SB');
    expect(messReceiptPrefix('Maa Annapurna Tiffin Service')).toBe('MAT');
    expect(messReceiptPrefix('१२३')).toBe('MS');
    expect(messReceiptNo('SB', 42)).toBe('SB-00042');
  });
  it('texts', () => {
    expect(messReceiptText({ business: 'Sharma Bhojnalaya', name: 'Rohit', amountPaise: 340000, receiptNo: 'SB-00001', balancePaise: 0 })).toBe(
      'Hi Rohit, we received ₹3,400 at Sharma Bhojnalaya. Receipt SB-00001. Balance: ₹0. Thank you!',
    );
    expect(messReceiptText({ business: 'SB', name: 'Rohit', amountPaise: 100, receiptNo: 'X', balancePaise: 0, guardianName: 'Suresh' }, 'hi')).toContain('Suresh');
    expect(messReminderText({ business: 'Sharma Bhojnalaya', name: 'Rohit', duePaise: 340000, upiId: 'sharma@upi' })).toContain('₹3,400 is pending');
    expect(messMenuText({ business: 'SB', date: '11 Dec', items: [{ meal: 'LUNCH', text: 'Rajma chawal' }, { meal: 'DINNER', text: ' ' }] })).toBe("SB: today's menu (11 Dec)\nLunch: Rajma chawal");
  });
});
