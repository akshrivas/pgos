import { describe, expect, it } from 'vitest';
import { divRound, formatINR, groupIndian, parseRupees, prorateToRupee, roundToRupee, rupees } from '../src';

describe('money (FSD §3: integer paise, no floats)', () => {
  it('converts whole rupees to paise', () => {
    expect(rupees(7000)).toBe(700_000);
    expect(() => rupees(10.5)).toThrow();
  });

  it('parses user input without float maths', () => {
    expect(parseRupees('7000')).toBe(700_000);
    expect(parseRupees('₹2,45,000')).toBe(24_500_000);
    expect(parseRupees('0.1')).toBe(10);
    expect(parseRupees('19.99')).toBe(1999);
    expect(parseRupees('-500')).toBe(-50_000);
    expect(parseRupees('1.234')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('')).toBeNull();
  });

  it('rounds integer division half away from zero', () => {
    expect(divRound(5, 2)).toBe(3);
    expect(divRound(-5, 2)).toBe(-3);
    expect(divRound(4, 3)).toBe(1);
    expect(divRound(7, 0 + 2)).toBe(4);
  });

  it('prorates to the nearest rupee: ₹7,000 × 12 ÷ 31 = ₹2,710', () => {
    expect(prorateToRupee(rupees(7000), 12, 31)).toBe(rupees(2710));
  });

  it('rounds paise to rupees', () => {
    expect(roundToRupee(270_968)).toBe(271_000);
    expect(roundToRupee(270_949)).toBe(270_900);
  });

  it('formats with Indian grouping (FSD §7 screen rules)', () => {
    expect(groupIndian(245000)).toBe('2,45,000');
    expect(groupIndian(12345678)).toBe('1,23,45,678');
    expect(groupIndian(999)).toBe('999');
    expect(formatINR(rupees(245000))).toBe('₹2,45,000');
    expect(formatINR(12345)).toBe('₹123.45');
    expect(formatINR(-rupees(2000))).toBe('-₹2,000');
    expect(formatINR(5, { showPaise: true })).toBe('₹0.05');
  });
});
