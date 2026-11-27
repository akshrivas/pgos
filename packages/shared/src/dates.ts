/**
 * Calendar dates (FSD §6.1 "All dates are in IST").
 *
 * Business dates (check-in, period start, due date…) are plain calendar days
 * with no time or zone, represented as ISO strings "YYYY-MM-DD" (`LocalDate`).
 * Arithmetic is done on UTC midnight internally so DST and the host time zone
 * never shift a day. Instants (received_at, created_at) are real timestamps;
 * use `toISTDate` to find which IST calendar day an instant falls on.
 */

export type LocalDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
/** IST is UTC+05:30 all year (no DST). */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface DateParts {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
}

export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false;
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export function parseDate(date: LocalDate): DateParts {
  const m = ISO_DATE.exec(date);
  if (!m || !isLocalDate(date)) throw new RangeError(`Invalid date "${date}", expected YYYY-MM-DD`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

export function makeDate(year: number, month: number, day: number): LocalDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toEpochDay(date: LocalDate): number {
  const { year, month, day } = parseDate(date);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

function fromEpochDay(epochDay: number): LocalDate {
  const d = new Date(epochDay * MS_PER_DAY);
  return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromEpochDay(toEpochDay(date) + days);
}

/** Whole days from `from` to `to` (to − from). */
export function diffDays(from: LocalDate, to: LocalDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

/** Inclusive number of days in [start, end]. */
export function daysInclusive(start: LocalDate, end: LocalDate): number {
  return diffDays(start, end) + 1;
}

export function compareDates(a: LocalDate, b: LocalDate): number {
  // ISO dates sort lexically.
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minDate(a: LocalDate, b: LocalDate): LocalDate {
  return a <= b ? a : b;
}

export function maxDate(a: LocalDate, b: LocalDate): LocalDate {
  return a >= b ? a : b;
}

/** Add whole months, keeping the day but clamping to the last day of shorter months. */
export function addMonthsClamped(year: number, month: number, months: number, day: number): LocalDate {
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return makeDate(y, m, Math.min(day, daysInMonth(y, m)));
}

/** The IST calendar day an instant falls on. */
export function toISTDate(instant: Date): LocalDate {
  const shifted = new Date(instant.getTime() + IST_OFFSET_MS);
  return makeDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

/** Today's date in IST. */
export function todayIST(now: Date = new Date()): LocalDate {
  return toISTDate(now);
}

/** The UTC instant at which an IST calendar day starts (00:00 IST). */
export function istStartOfDay(date: LocalDate): Date {
  return new Date(toEpochDay(date) * MS_PER_DAY - IST_OFFSET_MS);
}

/** First and last day of the month containing `date`. */
export function monthBounds(date: LocalDate): { start: LocalDate; end: LocalDate } {
  const { year, month } = parseDate(date);
  return { start: makeDate(year, month, 1), end: makeDate(year, month, daysInMonth(year, month)) };
}

/** "27 Nov 2026" (FSD §9 Language). Month names are localised by the app via i18n. */
export function formatDisplayDate(date: LocalDate, monthNames: readonly string[] = MONTHS_EN): string {
  const { year, month, day } = parseDate(date);
  return `${day} ${monthNames[month - 1]} ${year}`;
}
