import { describe, expect, it } from 'vitest';
import {
  bedLabels,
  can,
  canAccessProperty,
  deriveBedOccupancy,
  expandRoomRange,
  expenseNeedsApproval,
  formatReceiptNo,
  normalizeIndianPhone,
  otpVerifySchema,
  renderTemplate,
  resolvePropertySettings,
  roomBulkCreateSchema,
  summarizeOccupancy,
  suggestReceiptPrefix,
  templateFor,
  vacantBedLines,
  waMeUrl,
} from '../src';

describe('FR-2.2 bulk rooms', () => {
  it('expands ranges, keeping prefixes and padding', () => {
    expect(expandRoomRange('101', '110')).toHaveLength(10);
    expect(expandRoomRange('101', '103')).toEqual(['101', '102', '103']);
    expect(expandRoomRange('G1', 'G3')).toEqual(['G1', 'G2', 'G3']);
    expect(expandRoomRange('08', '10')).toEqual(['08', '09', '10']);
    expect(() => expandRoomRange('110', '101')).toThrow();
    expect(() => expandRoomRange('A1', 'B3')).toThrow();
  });

  it('labels beds A, B, C…', () => {
    expect(bedLabels(3)).toEqual(['A', 'B', 'C']);
    expect(() => bedLabels(7)).toThrow();
  });

  it('validates the bulk request', () => {
    expect(roomBulkCreateSchema.safeParse({ from: '101', to: '110', sharing: 2, billingMode: 'BED', rentPaise: 700000 }).success).toBe(true);
    expect(roomBulkCreateSchema.safeParse({ from: '101', to: '110', sharing: 7, billingMode: 'BED', rentPaise: 700000 }).success).toBe(false);
    expect(roomBulkCreateSchema.safeParse({ from: '101', to: '110', sharing: 2, billingMode: 'BED', rentPaise: 7000.5 }).success).toBe(false);
  });
});

describe('§4 derived occupancy', () => {
  it('derives bed status and occupancy %', () => {
    const statuses = [
      deriveBedOccupancy('ACTIVE', 'ACTIVE'),
      deriveBedOccupancy('ACTIVE', 'NOTICE'),
      deriveBedOccupancy('ACTIVE', null),
      deriveBedOccupancy('BLOCKED', null),
    ];
    expect(statuses).toEqual(['OCCUPIED', 'NOTICE', 'VACANT', 'BLOCKED']);
    expect(summarizeOccupancy(statuses)).toMatchObject({ activeBeds: 3, occupiedBeds: 1, noticeBeds: 1, vacantBeds: 1, occupancyPct: 66.7 });
  });
});

describe('FR-5.4 receipts', () => {
  it('formats gap-free receipt numbers', () => {
    expect(formatReceiptNo('SSP', 123)).toBe('SSP-000123');
    expect(suggestReceiptPrefix('Sai Shree PG')).toBe('SSP');
  });
});

describe('§5.10 WhatsApp links', () => {
  it('normalises Indian mobile numbers', () => {
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91-98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('+14155550100')).toBeNull();
  });

  it('FR-10.1 builds a pre-filled reminder in Hindi by default', () => {
    const text = renderTemplate(templateFor('RENT_REMINDER', 'hi'), {
      name: 'Ravi',
      amount: '₹7,000',
      due_date: '12 Mar 2026',
      upi_id: 'owner@upi',
      pg_name: 'Sai PG',
    });
    expect(text).toContain('Ravi');
    expect(text).toContain('₹7,000');
    expect(text).not.toMatch(/\{\w+\}/);
    expect(waMeUrl('+919876543210', text)).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
  });

  it('FR-10.5 owner overrides win; unknown placeholders are kept', () => {
    expect(templateFor('RENT_REMINDER', 'en', { 'RENT_REMINDER.en': 'Pay {amount} {foo}' })).toBe('Pay {amount} {foo}');
    expect(renderTemplate('Pay {amount} {foo}', { amount: '₹1' })).toBe('Pay ₹1 {foo}');
  });

  it('FR-10.3 lists vacant beds', () => {
    expect(vacantBedLines([{ room: '101', bed: 'A', sharing: 2, rentText: '₹7,000', amenities: ['AC'] }], 'en')).toBe('• 101-A: 2 sharing, ₹7,000 (AC)');
  });
});

describe('§2 permissions', () => {
  it('acceptance: a Manager cannot see profit or reverse a payment', () => {
    expect(can('MANAGER', 'reports.profit')).toBe(false);
    expect(can('MANAGER', 'payment.reverse')).toBe(false);
    expect(can('MANAGER', 'payment.record')).toBe(true);
    expect(can('OWNER', 'payment.reverse')).toBe(true);
  });

  it('acceptance: a Manager sees only assigned properties', () => {
    expect(canAccessProperty({ role: 'MANAGER', propertyIds: ['p1'] }, 'p1')).toBe(true);
    expect(canAccessProperty({ role: 'MANAGER', propertyIds: ['p1'] }, 'p2')).toBe(false);
    expect(canAccessProperty({ role: 'OWNER', propertyIds: [] }, 'p2')).toBe(true);
  });

  it('FR-7.2 manager expenses above the limit need approval', () => {
    expect(expenseNeedsApproval('MANAGER', 600_00, 500_00)).toBe(true);
    expect(expenseNeedsApproval('MANAGER', 400_00, 500_00)).toBe(false);
    expect(expenseNeedsApproval('OWNER', 10_000_00, null)).toBe(false);
  });
});

describe('schemas and settings', () => {
  it('normalises phone in the OTP request', () => {
    expect(otpVerifySchema.parse({ phone: '98765 43210', code: '123456' }).phone).toBe('+919876543210');
    expect(otpVerifySchema.safeParse({ phone: '98765 43210', code: '12345' }).success).toBe(false);
  });

  it('fills settings defaults (FSD §6 table)', () => {
    expect(resolvePropertySettings({ graceDays: 3 })).toMatchObject({
      billingCycle: { type: 'ANNIVERSARY' },
      graceDays: 3,
      noticeDays: 30,
      lateFee: { type: 'OFF' },
      deposit: { type: 'MONTHS', months: 1 },
      leavingMidPeriod: 'NO_REFUND',
    });
    expect(() => resolvePropertySettings({ graceDays: 16 })).toThrow();
  });
});

describe('reports helpers', () => {
  it('month ranges and shifts', async () => {
    const { monthRange, shiftMonth } = await import('../src');
    expect(monthRange('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(monthRange('2028-02').end).toBe('2028-02-29');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});

describe('FR-10.5 template editor', () => {
  it('flags placeholders the message kind does not support', async () => {
    const { unknownPlaceholders } = await import('../src');
    expect(unknownPlaceholders('RENT_REMINDER', 'Hi {name}, pay {amount} by {due_date} {foo}')).toEqual(['foo']);
    expect(unknownPlaceholders('RECEIPT', '{receipt_link} {balance}')).toEqual([]);
  });
});

describe('FR-10.1 parent messages', () => {
  it('picks the parent template kind and a salutation when no name is known', async () => {
    const { templateKindFor, guardianSalutation, templateFor, renderTemplate, unknownPlaceholders } = await import('../src');
    expect(templateKindFor('RECEIPT', 'GUARDIAN')).toBe('RECEIPT_GUARDIAN');
    expect(templateKindFor('RENT_REMINDER', 'GUARDIAN')).toBe('RENT_REMINDER_GUARDIAN');
    expect(templateKindFor('RECEIPT', 'TENANT')).toBe('RECEIPT');
    expect(guardianSalutation('  Suresh Kumar ', 'en')).toBe('Suresh Kumar');
    expect(guardianSalutation(null, 'en')).toBe('Sir/Madam');
    expect(guardianSalutation('', 'hi')).toBe('अभिभावक जी');
    const text = renderTemplate(templateFor('RECEIPT_GUARDIAN', 'en'), { guardian_name: 'Suresh Kumar', name: 'Ravi Kumar', amount: '₹4,000', receipt_no: 'SSP-000001', receipt_link: 'https://x/r/1', balance: '₹0', pg_name: 'Sai Shree PG' });
    expect(text).toBe('Hello Suresh Kumar, we received ₹4,000 for Ravi Kumar at Sai Shree PG. Receipt SSP-000001: https://x/r/1. Balance: ₹0.');
    expect(unknownPlaceholders('RECEIPT_GUARDIAN', templateFor('RECEIPT_GUARDIAN', 'hi'))).toEqual([]);
    expect(unknownPlaceholders('RENT_REMINDER_GUARDIAN', templateFor('RENT_REMINDER_GUARDIAN', 'hi'))).toEqual([]);
  });
});

describe('Public listings', () => {
  it('summarizes live vacancy and rent from the room grid', async () => {
    const { summarizeListing, isAcRoom, listingSlug } = await import('../src');
    const s = summarizeListing([
      { sharing: 2, rentPaise: 750000, wholeRoom: false, ac: true, totalBeds: 2, vacantBeds: 1 },
      { sharing: 3, rentPaise: 650000, wholeRoom: false, ac: false, totalBeds: 3, vacantBeds: 0 },
      { sharing: 1, rentPaise: 1200000, wholeRoom: true, ac: false, totalBeds: 1, vacantBeds: 1 },
    ]);
    expect(s).toMatchObject({ vacantBeds: 2, totalBeds: 6, minRentPaise: 650000, maxRentPaise: 1200000, hasAc: true });
    expect(s.options.map((o) => `${o.sharing}${o.ac ? 'AC' : ''}:${o.vacantBeds}`)).toEqual(['1:1', '2AC:1', '3:0']);
    expect(isAcRoom(['AC', 'Attached bath'])).toBe(true);
    expect(isAcRoom(['Air conditioned'])).toBe(true);
    expect(isAcRoom(['Attached bath', 'Balcony'])).toBe(false);
    expect(listingSlug('Sai Shree PG!', 'Kota')).toBe('sai-shree-pg-kota');
  });

  it('ranks listings with free beds first, then complete ones', async () => {
    const { listingScore } = await import('../src');
    const full = listingScore({ vacantBeds: 0, photos: 6, hasDescription: true, nearby: 3, amenities: 8, daysSinceUpdate: 0 });
    const freeBare = listingScore({ vacantBeds: 1, photos: 0, hasDescription: false, nearby: 0, amenities: 0, daysSinceUpdate: 90 });
    const freeRich = listingScore({ vacantBeds: 1, photos: 4, hasDescription: true, nearby: 2, amenities: 5, daysSinceUpdate: 2 });
    expect(freeBare).toBeGreaterThan(full);
    expect(freeRich).toBeGreaterThan(freeBare);
  });
});

describe('FR-2.2 simple room setup numbering', () => {
  it('numbers groups one after another and continues after existing rooms', async () => {
    const { numberRoomGroups, nextRoomNumber } = await import('../src/inventory');
    expect(numberRoomGroups('101', [{ count: 10 }, { count: 2 }])).toEqual([
      { from: '101', to: '110' },
      { from: '111', to: '112' },
    ]);
    expect(numberRoomGroups('101', [{ count: 3 }, { count: 2, start: '201' }, { count: 1 }])).toEqual([
      { from: '101', to: '103' },
      { from: '201', to: '202' },
      { from: '203', to: '203' },
    ]);
    expect(numberRoomGroups('G01', [{ count: 2 }])).toEqual([{ from: 'G01', to: 'G02' }]);
    expect(() => numberRoomGroups('A', [{ count: 1 }])).toThrow(RangeError);
    expect(() => numberRoomGroups('101', [{ count: 0 }])).toThrow(RangeError);
    expect(nextRoomNumber([])).toBe('101');
    expect(nextRoomNumber(['101', '112', 'G1'])).toBe('113');
  });
});
