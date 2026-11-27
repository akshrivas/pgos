import {
  addDays,
  addMonthsClamped,
  daysInclusive,
  daysInMonth,
  diffDays,
  makeDate,
  maxDate,
  minDate,
  parseDate,
  type LocalDate,
} from './dates';
import { prorateToRupee, type Paise } from './money';
import type { BillingCycle, PropertySettings } from './settings';

/**
 * Rent engine (FSD §5.4, §6.1). Pure functions only — the API's daily job
 * and check-in flow call these and persist the results.
 */

export interface RentPeriod {
  start: LocalDate;
  end: LocalDate;
}

export interface RentChargePlan extends RentPeriod {
  dueDate: LocalDate;
  amountPaise: Paise;
}

/**
 * The day of month periods start on. For anniversary billing it is the
 * check-in day (29–31 clamp to the last day of shorter months); for fixed-day
 * billing it is the configured day. Stored on the stay as `billing_anchor_day`
 * so later setting changes do not move an existing stay's cycle.
 */
export function billingAnchorDay(cycle: BillingCycle, checkInDate: LocalDate): number {
  return cycle.type === 'FIXED_DAY' ? cycle.day : parseDate(checkInDate).day;
}

/** The first period start strictly after `date` on the given anchor day. */
export function nextAnchorDate(date: LocalDate, anchorDay: number): LocalDate {
  const { year, month, day } = parseDate(date);
  const thisMonth = makeDate(year, month, Math.min(anchorDay, daysInMonth(year, month)));
  if (day < parseDate(thisMonth).day) return thisMonth;
  return addMonthsClamped(year, month, 1, anchorDay);
}

/** Period that starts on `start`; it ends the day before the next anchor date. */
export function periodStartingOn(start: LocalDate, anchorDay: number): RentPeriod {
  return { start, end: addDays(nextAnchorDate(start, anchorDay), -1) };
}

/** First period of a stay: from check-in to the day before the next anchor date (FSD §6.1). */
export function firstPeriod(checkInDate: LocalDate, anchorDay: number): RentPeriod {
  return periodStartingOn(checkInDate, anchorDay);
}

export function nextPeriod(previous: RentPeriod, anchorDay: number): RentPeriod {
  return periodStartingOn(addDays(previous.end, 1), anchorDay);
}

/** Due date = period start + N days (FSD §6 "Due date"). */
export function dueDateFor(periodStart: LocalDate, dueDays: number): LocalDate {
  return addDays(periodStart, dueDays);
}

/**
 * True when the period is shorter than a full cycle, which only happens for
 * the first period of a fixed-day stay that did not check in on the billing day.
 */
export function isPartialFirstPeriod(period: RentPeriod, anchorDay: number): boolean {
  const { year, month, day } = parseDate(period.start);
  return day !== Math.min(anchorDay, daysInMonth(year, month));
}

/**
 * Rent for the first period (FR-4.2). Anniversary stays always pay the full
 * month. A partial first period on a fixed-day cycle pays
 * monthly rent × days in the period ÷ days in the check-in month, rounded to
 * the nearest rupee — unless the property bills the full month.
 */
export function firstPeriodRent(
  period: RentPeriod,
  anchorDay: number,
  monthlyRentPaise: Paise,
  settings: Pick<PropertySettings, 'billingCycle' | 'firstMonthFixedDay'>,
): Paise {
  if (settings.billingCycle.type !== 'FIXED_DAY') return monthlyRentPaise;
  if (!isPartialFirstPeriod(period, anchorDay)) return monthlyRentPaise;
  if (settings.firstMonthFixedDay === 'FULL') return monthlyRentPaise;
  const { year, month } = parseDate(period.start);
  return prorateToRupee(monthlyRentPaise, daysInclusive(period.start, period.end), daysInMonth(year, month));
}

/** A stretch of a stay at one rent (a `stay_allocations` row). `end` null = open. */
export interface RentSegment {
  start: LocalDate;
  end: LocalDate | null;
  rentPaise: Paise;
}

/**
 * Monthly rent that applies to a period. A rent change (FR-3.6) is a new
 * segment starting on the effective date, so it applies from the first
 * period that starts on or after that date. When a bed transfer (FR-3.5)
 * splits a period between two rents, each part is charged by its days:
 * Σ rentᵢ × daysᵢ ÷ days in period, rounded to the nearest rupee.
 */
export function rentForPeriod(segments: readonly RentSegment[], period: RentPeriod): Paise {
  const periodDays = daysInclusive(period.start, period.end);
  const overlapping = segments
    .map((s) => ({
      rent: s.rentPaise,
      start: maxDate(s.start, period.start),
      end: s.end === null ? period.end : minDate(s.end, period.end),
    }))
    .filter((s) => s.start <= s.end);

  if (overlapping.length === 0) {
    throw new RangeError(`No rent segment covers period ${period.start}..${period.end}`);
  }
  const first = overlapping[0]!;
  if (overlapping.length === 1 && first.start === period.start && first.end === period.end) {
    return first.rent;
  }
  // Weighted by days; one rounding at the end keeps the total exact to the rupee.
  let weighted = 0;
  for (const s of overlapping) weighted += s.rent * daysInclusive(s.start, s.end);
  return prorateToRupee(weighted, 1, periodDays);
}

export interface StaySchedule {
  checkInDate: LocalDate;
  anchorDay: number;
  /** Last day rent is billed for: expected or actual checkout. Periods starting after it are not generated. */
  billUntil?: LocalDate | null;
}

/**
 * Periods the daily job must create (FR-4.1): every period not yet charged
 * whose start falls on or before today + lookahead. Catches up if the job
 * missed days. `lastChargedPeriod` is the latest RENT period already on the
 * ledger (null if none, e.g. a data import).
 */
export function periodsToGenerate(
  schedule: StaySchedule,
  lastChargedPeriod: RentPeriod | null,
  today: LocalDate,
  lookaheadDays = 3,
  maxPeriods = 24,
): RentPeriod[] {
  const horizon = addDays(today, lookaheadDays);
  const out: RentPeriod[] = [];
  let period = lastChargedPeriod
    ? nextPeriod(lastChargedPeriod, schedule.anchorDay)
    : firstPeriod(schedule.checkInDate, schedule.anchorDay);
  while (period.start <= horizon && out.length < maxPeriods) {
    if (schedule.billUntil && period.start > schedule.billUntil) break;
    out.push(period);
    period = nextPeriod(period, schedule.anchorDay);
  }
  return out;
}

/** The full first charge created at check-in (FR-3.3, FR-4.2). */
export function planFirstCharge(
  checkInDate: LocalDate,
  monthlyRentPaise: Paise,
  settings: Pick<PropertySettings, 'billingCycle' | 'firstMonthFixedDay' | 'dueDays'>,
): RentChargePlan & { anchorDay: number } {
  const anchorDay = billingAnchorDay(settings.billingCycle, checkInDate);
  const period = firstPeriod(checkInDate, anchorDay);
  return {
    ...period,
    anchorDay,
    dueDate: dueDateFor(period.start, settings.dueDays),
    amountPaise: firstPeriodRent(period, anchorDay, monthlyRentPaise, settings),
  };
}

/** Days from due date to today; ≤ 0 means not overdue yet. */
export function daysOverdue(dueDate: LocalDate, today: LocalDate): number {
  return diffDays(dueDate, today);
}

/** The billing period that contains `date` for a stay (date ≥ check-in). */
export function periodContaining(checkInDate: LocalDate, anchorDay: number, date: LocalDate): RentPeriod {
  let period = firstPeriod(checkInDate, anchorDay);
  while (period.end < date) period = nextPeriod(period, anchorDay);
  return period;
}

/**
 * First charge at check-in (FR-3.3, FR-4.2). A normal check-in bills its
 * first period. When an owner enters an existing tenant whose first period
 * is already over (activation, back-dated check-in), past periods are not
 * billed again: billing starts with the period that contains `today`, at the
 * full monthly rent.
 */
export function planCheckInCharge(
  checkInDate: LocalDate,
  today: LocalDate,
  monthlyRentPaise: Paise,
  settings: Pick<PropertySettings, 'billingCycle' | 'firstMonthFixedDay' | 'dueDays'>,
): RentChargePlan & { anchorDay: number; backdated: boolean } {
  const first = planFirstCharge(checkInDate, monthlyRentPaise, settings);
  if (first.end >= today) return { ...first, backdated: false };
  const period = periodContaining(checkInDate, first.anchorDay, today);
  return {
    ...period,
    anchorDay: first.anchorDay,
    dueDate: dueDateFor(period.start, settings.dueDays),
    amountPaise: monthlyRentPaise,
    backdated: true,
  };
}
