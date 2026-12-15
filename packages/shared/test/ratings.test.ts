import { describe, expect, it } from 'vitest';
import {
  overallScore,
  ratingEligibility,
  ratingMonthLabel,
  ratingRankPoints,
  ratingSubmitSchema,
  summarizeRatings,
  type RatingScores,
} from '../src';

const r = (v: number, food: number | null = v): RatingScores => ({ HYGIENE: v, FOOD: food, SAFETY: v, STUDY: v, MAINTENANCE: v, VALUE: v });

describe('RATING-1 who can be asked', () => {
  it('needs 30 days of stay, or a closed stay', () => {
    expect(ratingEligibility({ status: 'ACTIVE', checkInDate: '2026-11-16' }, '2026-12-15')).toBe('TOO_SOON');
    expect(ratingEligibility({ status: 'ACTIVE', checkInDate: '2026-11-15' }, '2026-12-15')).toBe('OK');
    expect(ratingEligibility({ status: 'NOTICE', checkInDate: '2026-12-01' }, '2026-12-15')).toBe('TOO_SOON');
    expect(ratingEligibility({ status: 'CLOSED', checkInDate: '2026-12-10' }, '2026-12-15')).toBe('OK');
  });
});

describe('RATING-2 scores', () => {
  it('validates 1–5 and makes food optional', () => {
    const ok = ratingSubmitSchema.parse({ scores: { HYGIENE: 5, SAFETY: 4, STUDY: 3, MAINTENANCE: 2, VALUE: 1 } });
    expect(ok.scores.FOOD).toBeNull();
    expect(ok.comment).toBe('');
    expect(() => ratingSubmitSchema.parse({ scores: { HYGIENE: 6, SAFETY: 4, STUDY: 3, MAINTENANCE: 2, VALUE: 1 } })).toThrow();
    expect(() => ratingSubmitSchema.parse({ scores: { HYGIENE: 4.5, SAFETY: 4, STUDY: 3, MAINTENANCE: 2, VALUE: 1 } })).toThrow();
    expect(() => ratingSubmitSchema.parse({ scores: { SAFETY: 4, STUDY: 3, MAINTENANCE: 2, VALUE: 1 } })).toThrow();
  });

  it('overall is the mean of rated categories', () => {
    expect(overallScore(r(4))).toBe(4);
    expect(overallScore({ HYGIENE: 5, FOOD: null, SAFETY: 4, STUDY: 4, MAINTENANCE: 3, VALUE: 4 })).toBe(4);
    expect(overallScore({ HYGIENE: 5, FOOD: 1, SAFETY: 5, STUDY: 5, MAINTENANCE: 5, VALUE: 5 })).toBe(4.3);
  });
});

describe('RATING-3 summary', () => {
  it('is hidden below three reviews', () => {
    expect(summarizeRatings([])).toBeNull();
    expect(summarizeRatings([r(5), r(4)])).toBeNull();
  });

  it('averages per category and leaves unrated food empty', () => {
    const s = summarizeRatings([r(5, null), r(4, null), r(3, null)])!;
    expect(s.count).toBe(3);
    expect(s.average).toBe(4);
    expect(s.categories.HYGIENE).toBe(4);
    expect(s.categories.FOOD).toBeNull();
    const t = summarizeRatings([r(5, 2), r(4, null), r(3, null)])!;
    expect(t.categories.FOOD).toBe(2);
  });

  it('ranks many good reviews above a few perfect ones', () => {
    expect(ratingRankPoints(null)).toBe(0);
    const few = ratingRankPoints({ count: 3, average: 5 });
    const many = ratingRankPoints({ count: 30, average: 4.6 });
    expect(many).toBeGreaterThan(few);
    expect(ratingRankPoints({ count: 10, average: 2 })).toBeLessThan(0);
    // Vacancy (1000+) always outranks ratings.
    expect(ratingRankPoints({ count: 200, average: 5 })).toBeLessThan(1000);
  });

  it('labels the month', () => {
    expect(ratingMonthLabel('2026-12-15')).toBe('Dec 2026');
  });
});

describe('SEARCH-0 text search', () => {
  it('needs every word, in any field and any case', async () => {
    const { matchesQuery } = await import('../src');
    expect(matchesQuery(['Shanti Boys PG', 'Coral Park', null], undefined)).toBe(true);
    expect(matchesQuery(['Shanti Boys PG', 'Coral Park'], '  coral   SHANTI ')).toBe(true);
    expect(matchesQuery(['Shanti Boys PG', 'Coral Park'], 'coral allen')).toBe(false);
  });
});

describe('REF-0 referral rules', () => {
  it('makes readable 8-letter codes and validates them', async () => {
    const { referralCodeFrom, referralCodeSchema, samePhone } = await import('../src');
    const code = referralCodeFrom(new Uint8Array([0, 1, 2, 3, 30, 31, 200, 255]));
    expect(code).toHaveLength(8);
    expect(code).not.toMatch(/[01ILO]/);
    expect(referralCodeSchema.parse(code.toLowerCase())).toBe(code);
    expect(referralCodeSchema.safeParse('ABC').success).toBe(false);
    expect(samePhone('+91 98765 43210', '9876543210')).toBe(true);
    expect(samePhone('9876543210', '9876543211')).toBe(false);
  });
});
