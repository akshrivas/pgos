/**
 * Mess Manager (MS-x): the kitchen app for MESS and TIFFIN partners. Members on a monthly plan
 * are billed every month from their start date; members on a meal card (PACK) pay for N meals
 * and each meal served is punched. Leave days take a member out of that day's cooking count.
 * Pure rules only; the API and the app share them.
 */
import { z } from 'zod';
import { addDays, compareDates, type LocalDate } from './dates';
import { USER_PAYMENT_METHODS, type Language } from './enums';
import { formatINR, type Paise } from './money';
import type { PartnerCategory } from './partners';
import { periodsToGenerate, type RentPeriod } from './rent';
import { localDateSchema, phoneSchema } from './schemas';

export const MEALS = ['BREAKFAST', 'LUNCH', 'DINNER'] as const;
export type Meal = (typeof MEALS)[number];

export const MESS_PLAN_KINDS = ['MONTHLY', 'PACK'] as const;
export type MessPlanKind = (typeof MESS_PLAN_KINDS)[number];

export const MESS_CHARGE_KINDS = ['PLAN', 'PACK', 'EXTRA'] as const;
export type MessChargeKind = (typeof MESS_CHARGE_KINDS)[number];

/** Partner categories that get the Mess Manager. */
export const MESS_MANAGER_CATEGORIES: readonly PartnerCategory[] = ['MESS', 'TIFFIN'];
export const hasMessManager = (category: PartnerCategory): boolean => MESS_MANAGER_CATEGORIES.includes(category);

export const MESS_PACK_MAX_MEALS = 200;

// ── Requests ────────────────────────────────────────────────────────────

const mealsSchema = z
  .array(z.enum(MEALS))
  .max(3)
  .transform((m) => MEALS.filter((x) => m.includes(x)));

export const messPlanSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    kind: z.enum(MESS_PLAN_KINDS),
    pricePaise: z.number().int().positive().max(10_000_000),
    meals: mealsSchema,
    /** Meals on one card; PACK only. */
    mealCount: z.number().int().min(1).max(MESS_PACK_MAX_MEALS).nullable().default(null),
    active: z.boolean().default(true),
  })
  .superRefine((p, ctx) => {
    if (p.meals.length === 0) ctx.addIssue({ code: 'custom', path: ['meals'], message: 'MEALS_REQUIRED' });
    if (p.kind === 'PACK' && !p.mealCount) ctx.addIssue({ code: 'custom', path: ['mealCount'], message: 'MEAL_COUNT_REQUIRED' });
  })
  .transform((p) => ({ ...p, mealCount: p.kind === 'PACK' ? p.mealCount : null }));
export type MessPlanInput = z.infer<typeof messPlanSchema>;

const optionalPhone = z.union([phoneSchema, z.literal('').transform(() => null), z.null()]).default(null);
const optionalText = (max: number) => z.string().trim().max(max).default('');

export const messMemberSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  guardianName: optionalText(80),
  guardianPhone: optionalPhone,
  /** PG and room, or delivery address for tiffin. */
  address: optionalText(200),
  note: optionalText(300),
});
export type MessMemberInput = z.infer<typeof messMemberSchema>;

export const messMemberCreateSchema = messMemberSchema.extend({
  planId: z.string().uuid(),
  startDate: localDateSchema,
  /** Price agreed with this member; defaults to the plan price. */
  pricePaise: z.number().int().positive().max(10_000_000).nullable().default(null),
});
export type MessMemberCreateInput = z.infer<typeof messMemberCreateSchema>;

/** Plan change takes effect from the next bill; the current month is not re-billed. */
export const messPlanChangeSchema = z.object({
  planId: z.string().uuid(),
  pricePaise: z.number().int().positive().max(10_000_000).nullable().default(null),
});
export type MessPlanChangeInput = z.infer<typeof messPlanChangeSchema>;

/** The member stops after `endDate` (last day served). No bill is made for a month that starts later. */
export const messStopSchema = z.object({ endDate: localDateSchema });
export type MessStopInput = z.infer<typeof messStopSchema>;

/** Leave: `meals` empty clears the day. */
export const messLeaveSchema = z.object({ memberId: z.string().uuid(), date: localDateSchema, meals: mealsSchema });
export type MessLeaveInput = z.infer<typeof messLeaveSchema>;

/** Punch a meal on a member's card (`served: false` undoes it). */
export const messPunchSchema = z.object({ memberId: z.string().uuid(), date: localDateSchema, meal: z.enum(MEALS), served: z.boolean() });
export type MessPunchInput = z.infer<typeof messPunchSchema>;

export const messPaymentSchema = z.object({
  memberId: z.string().uuid(),
  amountPaise: z.number().int().positive().max(10_000_000),
  method: z.enum(USER_PAYMENT_METHODS),
  paidOn: localDateSchema,
  note: optionalText(300),
});
export type MessPaymentInput = z.infer<typeof messPaymentSchema>;

export const messExtraChargeSchema = z.object({
  memberId: z.string().uuid(),
  amountPaise: z.number().int().positive().max(10_000_000),
  date: localDateSchema,
  note: z.string().trim().min(2).max(200),
});
export type MessExtraChargeInput = z.infer<typeof messExtraChargeSchema>;

export const messMenuSchema = z.object({ date: localDateSchema, meal: z.enum(MEALS), text: z.string().trim().max(400) });
export type MessMenuInput = z.infer<typeof messMenuSchema>;

export const messDayQuerySchema = z.object({ date: localDateSchema.optional() });

// ── Rules ───────────────────────────────────────────────────────────────

export interface MessMemberDay {
  kind: MessPlanKind;
  meals: readonly Meal[];
  startDate: LocalDate;
  endDate: LocalDate | null;
  /** Meals the member said they will skip that day. */
  leave: readonly Meal[];
  /** PACK only: meals left on the card. */
  remaining?: number;
}

/** True when the member is being served on `date` (start ≤ date ≤ end). */
export function messActiveOn(m: Pick<MessMemberDay, 'startDate' | 'endDate'>, date: LocalDate): boolean {
  return compareDates(m.startDate, date) <= 0 && (!m.endDate || compareDates(date, m.endDate) <= 0);
}

/** Meals a member will eat on a day: plan meals minus leave. A card with nothing left eats nothing. */
export function messMealsFor(m: MessMemberDay, date: LocalDate): Meal[] {
  if (!messActiveOn(m, date)) return [];
  if (m.kind === 'PACK' && (m.remaining ?? 0) <= 0) return [];
  return m.meals.filter((x) => !m.leave.includes(x));
}

export type MealCounts = Record<Meal, number>;

/** How many plates to cook for each meal (MS-2). */
export function messCounts(members: readonly MessMemberDay[], date: LocalDate): MealCounts {
  const out: MealCounts = { BREAKFAST: 0, LUNCH: 0, DINNER: 0 };
  for (const m of members) for (const meal of messMealsFor(m, date)) out[meal] += 1;
  return out;
}

/** Meals left on a card: meals bought (net of reversed cards) minus meals punched. */
export function packRemaining(mealsBought: number, mealsServed: number): number {
  return Math.max(0, mealsBought - mealsServed);
}

export interface MessLedgerRow {
  amountPaise: Paise;
}

/** What the member owes: charges minus payments (reversals carry negative amounts). Negative = advance. */
export function messBalance(charges: readonly MessLedgerRow[], payments: readonly MessLedgerRow[]): Paise {
  return charges.reduce((a, c) => a + c.amountPaise, 0) - payments.reduce((a, p) => a + p.amountPaise, 0);
}

/**
 * Monthly bills the daily job must create (MS-3): one per month from the start date, billed on
 * the first day of the month it covers (paid in advance), up to the stop date.
 */
export function messPeriodsToBill(startDate: LocalDate, endDate: LocalDate | null, lastBilled: RentPeriod | null, today: LocalDate): RentPeriod[] {
  const anchorDay = Number(startDate.slice(8, 10));
  return periodsToGenerate({ checkInDate: startDate, anchorDay, billUntil: endDate }, lastBilled, today, 0);
}

/** Receipt prefix from the business name: "Sharma Bhojnalaya" → "SB". */
export function messReceiptPrefix(businessName: string): string {
  const letters = businessName
    .replace(/[^A-Za-z ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (letters || 'MS').slice(0, 3);
}

export function messReceiptNo(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(5, '0')}`;
}

// ── WhatsApp texts ──────────────────────────────────────────────────────

const MEAL_NAMES: Record<Language, Record<Meal, string>> = {
  en: { BREAKFAST: 'Breakfast', LUNCH: 'Lunch', DINNER: 'Dinner' },
  hi: { BREAKFAST: 'नाश्ता', LUNCH: 'दोपहर का खाना', DINNER: 'रात का खाना' },
};
export const mealName = (meal: Meal, lang: Language = 'en'): string => MEAL_NAMES[lang][meal];

export function messReceiptText(
  v: { business: string; name: string; amountPaise: Paise; receiptNo: string; balancePaise: Paise; guardianName?: string | null },
  lang: Language = 'en',
): string {
  const amount = formatINR(v.amountPaise);
  const left = v.balancePaise > 0 ? formatINR(v.balancePaise) : formatINR(0);
  if (lang === 'hi') {
    return v.guardianName
      ? `नमस्ते ${v.guardianName}, ${v.business} में ${v.name} के लिए ${amount} का भुगतान मिला। रसीद नं. ${v.receiptNo}। बाकी: ${left}। धन्यवाद!`
      : `नमस्ते ${v.name}, ${v.business} में ${amount} का भुगतान मिला। रसीद नं. ${v.receiptNo}। बाकी: ${left}। धन्यवाद!`;
  }
  return v.guardianName
    ? `Hello ${v.guardianName}, we received ${amount} for ${v.name} at ${v.business}. Receipt ${v.receiptNo}. Balance: ${left}. Thank you!`
    : `Hi ${v.name}, we received ${amount} at ${v.business}. Receipt ${v.receiptNo}. Balance: ${left}. Thank you!`;
}

export function messReminderText(v: { business: string; name: string; duePaise: Paise; upiId?: string | null }, lang: Language = 'en'): string {
  const due = formatINR(v.duePaise);
  if (lang === 'hi') return `नमस्ते ${v.name}, ${v.business} का ${due} बाकी है।${v.upiId ? ` UPI: ${v.upiId}।` : ''} कृपया जल्दी जमा करें। धन्यवाद!`;
  return `Hi ${v.name}, ${due} is pending at ${v.business}.${v.upiId ? ` UPI: ${v.upiId}.` : ''} Please pay at the earliest. Thank you!`;
}

export function messMenuText(v: { business: string; date: string; items: { meal: Meal; text: string }[] }, lang: Language = 'en'): string {
  const lines = v.items.filter((i) => i.text.trim()).map((i) => `${mealName(i.meal, lang)}: ${i.text.trim()}`);
  const head = lang === 'hi' ? `${v.business}: आज का मेनू (${v.date})` : `${v.business}: today's menu (${v.date})`;
  return [head, ...lines].join('\n');
}

/** Day after `date`, for the "tomorrow" count. */
export const messTomorrow = (date: LocalDate): LocalDate => addDays(date, 1);
