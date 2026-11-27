/**
 * Money rules (FSD §3 "Money"): every amount is an integer number of paise.
 * No floats anywhere. The database stores BIGINT; JS numbers are exact for
 * integers up to 2^53, i.e. ~₹90 lakh crore, far beyond any PG ledger.
 */

/** An integer amount in paise. Branded so plain numbers are not passed by accident. */
export type Paise = number & { readonly __brand?: 'Paise' };

export const PAISE_PER_RUPEE = 100;

export function isPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertPaise(value: number, label = 'amount'): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be an integer number of paise, got ${value}`);
  }
  return value;
}

/** Whole rupees → paise. Only accepts whole rupees or exact two-decimal input strings. */
export function rupees(value: number): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`rupees() takes whole rupees, got ${value}; use parseRupees for decimals`);
  }
  return value * PAISE_PER_RUPEE;
}

/**
 * Parse user input such as "7000", "7,000", "₹2,45,000.50" into paise without
 * floating-point arithmetic. Returns null when the input is not a valid amount.
 */
export function parseRupees(input: string): Paise | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const [, sign, whole, frac = ''] = match;
  const paise = Number(whole) * PAISE_PER_RUPEE + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  return sign ? -paise : paise;
}

/**
 * Integer division rounded to the nearest integer, halves away from zero.
 * Used for every proration so the result never depends on float rounding.
 */
export function divRound(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new RangeError('divRound takes integers');
  }
  if (denominator === 0) throw new RangeError('division by zero');
  const sign = Math.sign(numerator) * Math.sign(denominator);
  const n = Math.abs(numerator);
  const d = Math.abs(denominator);
  const q = Math.floor(n / d);
  const r = n - q * d;
  const rounded = r * 2 >= d ? q + 1 : q;
  return sign * rounded;
}

/**
 * Prorate an amount: amount × numerator ÷ denominator, rounded to the nearest
 * whole rupee (FSD §6.1 "Prorated amounts are rounded to the nearest rupee").
 */
export function prorateToRupee(amount: Paise, numerator: number, denominator: number): Paise {
  const rupeeUnits = divRound(amount * numerator, denominator * PAISE_PER_RUPEE);
  return rupeeUnits * PAISE_PER_RUPEE;
}

/** Round a paise amount to the nearest whole rupee. */
export function roundToRupee(amount: Paise): Paise {
  return divRound(amount, PAISE_PER_RUPEE) * PAISE_PER_RUPEE;
}

export function sumPaise(values: readonly Paise[]): Paise {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/** Indian digit grouping: 245000 → "2,45,000". */
export function groupIndian(whole: number): string {
  const digits = String(Math.abs(Math.trunc(whole)));
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`;
}

export interface FormatInrOptions {
  /** Show paise when the amount is not a whole rupee (default true). */
  showPaise?: boolean;
  /** Prefix with ₹ (default true). */
  symbol?: boolean;
}

/** Format paise as rupees with Indian grouping: 24500000 → "₹2,45,000". */
export function formatINR(amount: Paise, options: FormatInrOptions = {}): string {
  const { showPaise = true, symbol = true } = options;
  const negative = amount < 0;
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / PAISE_PER_RUPEE);
  const fraction = abs % PAISE_PER_RUPEE;
  let text = groupIndian(whole);
  if (showPaise && fraction !== 0) text += `.${String(fraction).padStart(2, '0')}`;
  return `${negative ? '-' : ''}${symbol ? '₹' : ''}${text}`;
}
