import { describe, expect, it } from 'vitest';
import { enquiryCreateSchema, partnerApplySchema, partnerSlug, partnerUpdateSchema, reviewDecisionSchema, rupees } from '../src';

describe('partners (Marketplace FSD §8–§11)', () => {
  const apply = { businessName: 'Maa Annapurna Mess', contactName: 'Sunita', phone: '98111 00001', category: 'MESS', city: 'Kota', consent: true };

  it('an application needs consent and a valid phone; the phone is normalised', () => {
    expect(partnerApplySchema.parse(apply)).toMatchObject({ phone: '+919811100001', priceFromPaise: null, priceUnit: 'MONTH', locality: '' });
    expect(partnerApplySchema.safeParse({ ...apply, consent: false }).success).toBe(false);
    expect(partnerApplySchema.safeParse({ ...apply, phone: '12345' }).success).toBe(false);
    expect(partnerApplySchema.safeParse({ ...apply, category: 'SPA' }).success).toBe(false);
  });

  it('prices are whole paise and photos must be https', () => {
    const base = { businessName: 'X Mess', contactName: 'Sunita', category: 'TIFFIN', city: 'Kota', contactPhone: '9811100001' };
    expect(partnerUpdateSchema.parse({ ...base, priceFromPaise: rupees(3200) }).priceFromPaise).toBe(320000);
    expect(partnerUpdateSchema.safeParse({ ...base, priceFromPaise: 1.5 }).success).toBe(false);
    expect(partnerUpdateSchema.safeParse({ ...base, photos: ['http://x.com/a.jpg'] }).success).toBe(false);
  });

  it('rejecting or suspending needs a note; approving does not', () => {
    expect(reviewDecisionSchema.safeParse({ status: 'APPROVED' }).success).toBe(true);
    expect(reviewDecisionSchema.safeParse({ status: 'REJECTED' }).success).toBe(false);
    expect(reviewDecisionSchema.safeParse({ status: 'SUSPENDED', note: 'Fake photos' }).success).toBe(true);
    expect(reviewDecisionSchema.safeParse({ status: 'PENDING' }).success).toBe(false);
  });

  it('PG enquiries record consent', () => {
    expect(enquiryCreateSchema.safeParse({ name: 'Amit', phone: '9123400000' }).success).toBe(false);
    expect(enquiryCreateSchema.safeParse({ name: 'Amit', phone: '9123400000', consent: true }).success).toBe(true);
  });

  it('slugs', () => {
    expect(partnerSlug('Maa Annapurna Mess', 'Kota')).toBe('maa-annapurna-mess-kota');
  });
});
