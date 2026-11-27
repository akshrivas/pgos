import { describe, expect, it } from 'vitest';
import { addDays, addMonthsClamped, daysInclusive, diffDays, formatDisplayDate, isLocalDate, istStartOfDay, toISTDate } from '../src';

describe('dates (FSD §6.1: all dates in IST)', () => {
  it('validates ISO dates', () => {
    expect(isLocalDate('2026-02-28')).toBe(true);
    expect(isLocalDate('2026-02-29')).toBe(false);
    expect(isLocalDate('2028-02-29')).toBe(true);
    expect(isLocalDate('2026-2-1')).toBe(false);
  });

  it('does day arithmetic across months and years', () => {
    expect(addDays('2026-03-31', 1)).toBe('2026-04-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2026-03-12', '2026-04-11')).toBe(30);
    expect(daysInclusive('2026-03-20', '2026-03-31')).toBe(12);
  });

  it('clamps month addition to the last day', () => {
    expect(addMonthsClamped(2026, 1, 1, 31)).toBe('2026-02-28');
    expect(addMonthsClamped(2026, 12, 1, 15)).toBe('2027-01-15');
  });

  it('maps instants to the IST calendar day', () => {
    expect(toISTDate(new Date('2026-11-26T18:29:59Z'))).toBe('2026-11-26');
    expect(toISTDate(new Date('2026-11-26T18:30:00Z'))).toBe('2026-11-27');
    expect(istStartOfDay('2026-11-27').toISOString()).toBe('2026-11-26T18:30:00.000Z');
  });

  it('formats as 27 Nov 2026 (FSD §9)', () => {
    expect(formatDisplayDate('2026-11-27')).toBe('27 Nov 2026');
  });
});
