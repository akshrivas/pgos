import { addDays, diffDays, type LocalDate } from './dates';
import type { Paise } from './money';
import type { LateFeeRule } from './settings';

/**
 * Late fee (FSD §6.3, FR-4.3). The daily `latefee.apply` job calls
 * `planLateFee` for every RENT charge and applies the returned action, so the
 * job is safe to re-run: the same inputs always give NONE the second time.
 */

export interface LateFeeInput {
  rule: LateFeeRule;
  graceDays: number;
  rentDueDate: LocalDate;
  /** Outstanding on the RENT charge right now. */
  rentOutstandingPaise: Paise;
  /** The current (not reversed) LATE_FEE charge for this rent charge, if any. */
  existing: { chargeId: string; amountPaise: Paise } | null;
  /** The Owner waived the fee for this rent charge (a reversed LATE_FEE exists). Never re-create it. */
  waived?: boolean;
  today: LocalDate;
}

export type LateFeeAction =
  | { type: 'NONE' }
  | { type: 'CREATE'; amountPaise: Paise }
  /** Per-day fee: reverse the current LATE_FEE charge and create one for the new total. */
  | { type: 'REPLACE'; reverseChargeId: string; amountPaise: Paise };

/** Fee applies from the day after due date + grace days. */
export function lateFeeStartDate(rentDueDate: LocalDate, graceDays: number): LocalDate {
  return addDays(rentDueDate, graceDays + 1);
}

export function lateFeeTarget(rule: LateFeeRule, rentDueDate: LocalDate, graceDays: number, today: LocalDate): Paise {
  const start = lateFeeStartDate(rentDueDate, graceDays);
  if (today < start) return 0;
  switch (rule.type) {
    case 'OFF':
      return 0;
    case 'FLAT':
      return rule.amountPaise;
    case 'PER_DAY': {
      const days = diffDays(start, today) + 1;
      return Math.min(rule.perDayPaise * days, rule.capPaise);
    }
  }
}

export function planLateFee(input: LateFeeInput): LateFeeAction {
  const { rule, existing } = input;
  if (rule.type === 'OFF' || input.waived) return { type: 'NONE' };
  // Once the rent is paid the fee stops growing; an existing fee stays on the ledger.
  if (input.rentOutstandingPaise <= 0) return { type: 'NONE' };

  const target = lateFeeTarget(rule, input.rentDueDate, input.graceDays, input.today);
  if (target <= 0) return { type: 'NONE' };

  if (!existing) return { type: 'CREATE', amountPaise: target };
  // Flat: one charge per overdue rent charge, never re-created.
  if (rule.type === 'FLAT') return { type: 'NONE' };
  // Per day: only grows, until the cap.
  if (target <= existing.amountPaise) return { type: 'NONE' };
  return { type: 'REPLACE', reverseChargeId: existing.chargeId, amountPaise: target };
}
