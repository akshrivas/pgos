import type { LocalDate } from '@pgos/shared';

/** BIGINT paise from Prisma → number. Throws if it could lose precision. */
export function toPaise(value: bigint): number;
export function toPaise(value: bigint | null): number | null;
export function toPaise(value: bigint | null): number | null {
  if (value === null) return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError('Amount exceeds safe integer range');
  return n;
}

export function fromPaise(value: number): bigint {
  if (!Number.isSafeInteger(value)) throw new RangeError('Amount must be integer paise');
  return BigInt(value);
}

/** Prisma DATE columns arrive as UTC-midnight Date objects. */
export function toLocalDate(value: Date): LocalDate;
export function toLocalDate(value: Date | null): LocalDate | null;
export function toLocalDate(value: Date | null): LocalDate | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

export function fromLocalDate(value: LocalDate): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
