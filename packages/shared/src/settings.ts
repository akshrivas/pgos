import { z } from 'zod';

/**
 * Property-level business rules (FSD §6). Every rule has a default so one
 * engine serves different PGs. Defaults must be confirmed with pilot owners
 * (FSD §10.3) — change them here only.
 */

const paise = z.number().int().nonnegative();

export const billingCycleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ANNIVERSARY') }),
  z.object({ type: z.literal('FIXED_DAY'), day: z.number().int().min(1).max(28) }),
]);
export type BillingCycle = z.infer<typeof billingCycleSchema>;

export const lateFeeRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('OFF') }),
  z.object({ type: z.literal('FLAT'), amountPaise: paise.positive() }),
  z.object({ type: z.literal('PER_DAY'), perDayPaise: paise.positive(), capPaise: paise.positive() }),
]);
export type LateFeeRule = z.infer<typeof lateFeeRuleSchema>;

export const depositRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('NONE') }),
  z.object({ type: z.literal('FIXED'), amountPaise: paise.positive() }),
  z.object({ type: z.literal('MONTHS'), months: z.number().int().min(1).max(6) }),
]);
export type DepositRule = z.infer<typeof depositRuleSchema>;

export const propertySettingsSchema = z.object({
  billingCycle: billingCycleSchema,
  firstMonthFixedDay: z.enum(['PRORATE', 'FULL']),
  /** Due date = period start + N days. */
  dueDays: z.number().int().min(0).max(28),
  graceDays: z.number().int().min(0).max(15),
  lateFee: lateFeeRuleSchema,
  deposit: depositRuleSchema,
  noticeDays: z.number().int().min(0).max(60),
  shortNotice: z.enum(['DEDUCT', 'IGNORE']),
  leavingMidPeriod: z.enum(['NO_REFUND', 'PRORATE']),
  /** One-time fee charged at check-in (admission or maintenance fee); 0 = none. */
  checkInFeePaise: paise,
  /** Reward to a tenant whose friend checks in through their referral; 0 = referrals off. */
  referralRewardPaise: paise.max(10_000_000),
});
export type PropertySettings = z.infer<typeof propertySettingsSchema>;

export const DEFAULT_PROPERTY_SETTINGS: PropertySettings = Object.freeze({
  billingCycle: { type: 'ANNIVERSARY' },
  firstMonthFixedDay: 'PRORATE',
  dueDays: 0,
  graceDays: 5,
  lateFee: { type: 'OFF' },
  deposit: { type: 'MONTHS', months: 1 },
  noticeDays: 30,
  shortNotice: 'DEDUCT',
  leavingMidPeriod: 'NO_REFUND',
  checkInFeePaise: 0,
  referralRewardPaise: 0,
}) as PropertySettings;

/** Partial update payload for PATCH /properties/:id/settings. */
export const propertySettingsPatchSchema = propertySettingsSchema.partial();

/** Merge stored (possibly partial/legacy) JSON with defaults and validate. */
export function resolvePropertySettings(stored: unknown): PropertySettings {
  const base = typeof stored === 'object' && stored !== null ? stored : {};
  return propertySettingsSchema.parse({ ...DEFAULT_PROPERTY_SETTINGS, ...base });
}

/** Organisation-level settings JSON (FSD §4 organizations.settings). */
export const orgSettingsSchema = z.object({
  /** Defaults copied into each new property. */
  propertyDefaults: propertySettingsSchema.partial().default({}),
  receiptFooter: z.string().max(200).default(''),
  /** Owner-edited WhatsApp templates keyed by `${kind}.${language}` (FR-10.5). */
  messageTemplates: z.record(z.string(), z.string().max(1000)).default({}),
});
export type OrgSettings = z.infer<typeof orgSettingsSchema>;

export function resolveOrgSettings(stored: unknown): OrgSettings {
  return orgSettingsSchema.parse(typeof stored === 'object' && stored !== null ? stored : {});
}

/** Agreed deposit from the property rule (FR-6.1); can be overridden per stay. */
export function defaultDepositPaise(rule: DepositRule, monthlyRentPaise: number): number {
  switch (rule.type) {
    case 'NONE':
      return 0;
    case 'FIXED':
      return rule.amountPaise;
    case 'MONTHS':
      return monthlyRentPaise * rule.months;
  }
}
