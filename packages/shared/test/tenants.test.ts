import { describe, expect, it } from 'vitest';
import {
  checkInSchema,
  DEFAULT_PROPERTY_SETTINGS,
  defaultExpectedCheckout,
  idLast4,
  isValidIdNumber,
  noticeSchema,
  periodContaining,
  planCheckInCharge,
  rupees,
  tenantCreateSchema,
  tenantStatus,
} from '../src';

describe('FR-3.2 ID numbers', () => {
  it('validates by type and keeps the last 4 digits', () => {
    expect(isValidIdNumber('AADHAAR', '1234 5678 9012')).toBe(true);
    expect(isValidIdNumber('AADHAAR', '1234 5678')).toBe(false);
    expect(isValidIdNumber('PAN', 'abcde1234f')).toBe(true);
    expect(isValidIdNumber('PAN', 'ABCDE12345')).toBe(false);
    expect(idLast4('1234 5678 9012')).toBe('9012');
  });

  it('requires the consent checkbox before saving an ID', () => {
    const base = { name: 'Ravi Kumar', phone: '9000000001' };
    expect(tenantCreateSchema.safeParse({ ...base, id: { type: 'AADHAAR', number: '123456789012', consent: true } }).success).toBe(true);
    const noConsent = tenantCreateSchema.safeParse({ ...base, id: { type: 'AADHAAR', number: '123456789012', consent: false } });
    expect(noConsent.success).toBe(false);
    expect(JSON.stringify(noConsent.error?.issues)).toContain('CONSENT_REQUIRED');
  });

  it('FR-3.1 name and phone are required; others optional', () => {
    expect(tenantCreateSchema.parse({ name: 'Ravi Kumar', phone: '98765 43210', altPhone: '' })).toMatchObject({ phone: '+919876543210', altPhone: undefined });
    expect(tenantCreateSchema.safeParse({ name: 'Ravi Kumar' }).success).toBe(false);
  });
});

describe('FR-3.3 check-in charge', () => {
  const s = DEFAULT_PROPERTY_SETTINGS;

  it('a check-in today bills its first period', () => {
    expect(planCheckInCharge('2026-03-12', '2026-03-12', rupees(7000), s)).toMatchObject({ start: '2026-03-12', end: '2026-04-11', amountPaise: rupees(7000), backdated: false });
  });

  it('a back-dated check-in still inside its first period bills that period', () => {
    expect(planCheckInCharge('2026-03-12', '2026-04-01', rupees(7000), s)).toMatchObject({ start: '2026-03-12', backdated: false });
  });

  it('an existing tenant entered later starts billing from the current period', () => {
    expect(planCheckInCharge('2025-06-12', '2026-03-20', rupees(7000), s)).toMatchObject({
      start: '2026-03-12',
      end: '2026-04-11',
      amountPaise: rupees(7000),
      anchorDay: 12,
      backdated: true,
    });
  });

  it('finds the period containing a date', () => {
    expect(periodContaining('2026-01-31', 31, '2026-03-15')).toEqual({ start: '2026-02-28', end: '2026-03-30' });
  });

  it('ROOM billing check-in has no bed', () => {
    expect(checkInSchema.parse({ tenantId: crypto.randomUUID(), roomId: crypto.randomUUID(), checkInDate: '2026-03-12', rentPaise: 1 }).bedId).toBeNull();
  });
});

describe('FR-3.7 / FR-3.9 notice and status', () => {
  it('expected checkout defaults to notice + notice period', () => {
    expect(defaultExpectedCheckout('2026-03-01', 30)).toBe('2026-03-31');
    expect(noticeSchema.safeParse({ noticeDate: '2026-03-10', expectedCheckoutDate: '2026-03-01' }).success).toBe(false);
  });

  it('derives the tenant filter status', () => {
    expect(tenantStatus(null)).toBe('NEW');
    expect(tenantStatus({ status: 'ACTIVE' })).toBe('ACTIVE');
    expect(tenantStatus({ status: 'CLOSED' })).toBe('PAST');
  });
});
