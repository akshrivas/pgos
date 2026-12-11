/**
 * Laundry Manager (LD-x): the shop app for LAUNDRY partners. A customer hands over clothes, the
 * shop records an order (kg and/or pieces from its price list), washes, marks it ready (WhatsApp),
 * and delivers. Customers on a monthly plan get a kg quota each month; kg above it is charged at
 * the normal rate. Pure rules only; the API and the app share them.
 */
import { z } from 'zod';
import { addDays, type LocalDate } from './dates';
import { USER_PAYMENT_METHODS, type Language } from './enums';
import { divRound, formatINR, type Paise } from './money';
import type { PartnerCategory } from './partners';
import { localDateSchema, phoneSchema } from './schemas';

export const LAUNDRY_UNITS = ['KG', 'PIECE'] as const;
export type LaundryUnit = (typeof LAUNDRY_UNITS)[number];

export const LAUNDRY_STATUSES = ['RECEIVED', 'READY', 'DELIVERED', 'CANCELLED'] as const;
export type LaundryStatus = (typeof LAUNDRY_STATUSES)[number];

export const LAUNDRY_CHARGE_KINDS = ['ORDER', 'PLAN', 'EXTRA'] as const;
export type LaundryChargeKind = (typeof LAUNDRY_CHARGE_KINDS)[number];

export const LAUNDRY_MANAGER_CATEGORIES: readonly PartnerCategory[] = ['LAUNDRY'];
export const hasLaundryManager = (category: PartnerCategory): boolean => LAUNDRY_MANAGER_CATEGORIES.includes(category);

/** Days from hand-over to the promised ready date, by default. */
export const LAUNDRY_DEFAULT_DAYS = 2;
export const LAUNDRY_MAX_GRAMS = 100_000;
export const LAUNDRY_MAX_PIECES = 500;

// ── Requests ────────────────────────────────────────────────────────────

const price = z.number().int().positive().max(10_000_000);

export const laundryServiceSchema = z.object({
  name: z.string().trim().min(2).max(60),
  unit: z.enum(LAUNDRY_UNITS),
  /** Per kg or per piece. */
  pricePaise: price,
  active: z.boolean().default(true),
});
export type LaundryServiceInput = z.infer<typeof laundryServiceSchema>;

export const laundryPlanSchema = z.object({
  name: z.string().trim().min(2).max(60),
  pricePaise: price,
  /** Kg included each month, in grams. */
  quotaGrams: z.number().int().min(1000).max(LAUNDRY_MAX_GRAMS),
  active: z.boolean().default(true),
});
export type LaundryPlanInput = z.infer<typeof laundryPlanSchema>;

export const laundryCustomerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  address: z.string().trim().max(200).default(''),
  note: z.string().trim().max(300).default(''),
});
export type LaundryCustomerInput = z.infer<typeof laundryCustomerSchema>;

export const laundryCustomerCreateSchema = laundryCustomerSchema.extend({
  planId: z.string().uuid().nullable().default(null),
  pricePaise: price.nullable().default(null),
});
export type LaundryCustomerCreateInput = z.infer<typeof laundryCustomerCreateSchema>;

/** `planId: null` stops the plan (no more monthly bills); a plan on a customer without one starts today. */
export const laundryPlanChangeSchema = z.object({
  planId: z.string().uuid().nullable(),
  pricePaise: price.nullable().default(null),
});
export type LaundryPlanChangeInput = z.infer<typeof laundryPlanChangeSchema>;

export const laundryOrderSchema = z
  .object({
    customerId: z.string().uuid(),
    /** grams for KG services, count for PIECE services. */
    items: z.array(z.object({ serviceId: z.string().uuid(), qty: z.number().int().positive().max(LAUNDRY_MAX_GRAMS) })).min(1).max(20),
    /** Clothes handed over, counted at the counter (proof if something goes missing). */
    pieces: z.number().int().min(0).max(LAUNDRY_MAX_PIECES).default(0),
    readyBy: localDateSchema,
    note: z.string().trim().max(300).default(''),
  })
  .superRefine((o, ctx) => {
    const ids = o.items.map((i) => i.serviceId);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['items'], message: 'DUPLICATE_SERVICE' });
  });
export type LaundryOrderInput = z.infer<typeof laundryOrderSchema>;

export const laundryStatusSchema = z.object({ status: z.enum(['RECEIVED', 'READY', 'DELIVERED']) });
export type LaundryStatusInput = z.infer<typeof laundryStatusSchema>;

export const laundryPaymentSchema = z.object({
  customerId: z.string().uuid(),
  amountPaise: price,
  method: z.enum(USER_PAYMENT_METHODS),
  paidOn: localDateSchema,
  note: z.string().trim().max(300).default(''),
});
export type LaundryPaymentInput = z.infer<typeof laundryPaymentSchema>;

export const laundryOrdersQuerySchema = z.object({
  status: z.enum(LAUNDRY_STATUSES).optional(),
  customerId: z.string().uuid().optional(),
});

// ── Rules ───────────────────────────────────────────────────────────────

export interface LaundryPriceItem {
  serviceId: string;
  name: string;
  unit: LaundryUnit;
  ratePaise: Paise;
  qty: number;
}

export interface LaundryPricedLine extends LaundryPriceItem {
  /** Grams taken from the monthly plan (KG lines only). */
  coveredQty: number;
  amountPaise: Paise;
}

/** Price of `qty` at `ratePaise` per kg (qty in grams) or per piece, rounded to the rupee. */
export function laundryLineAmount(unit: LaundryUnit, ratePaise: Paise, qty: number): Paise {
  if (unit === 'PIECE') return ratePaise * qty;
  return divRound(ratePaise * qty, 100_000) * 100;
}

/**
 * Price an order (LD-2). Kg lines use the plan quota first, in the order given; pieces are never
 * covered. Returns the lines, grams covered by the plan, and the total to bill.
 */
export function priceLaundryOrder(items: readonly LaundryPriceItem[], quotaLeftGrams: number): { lines: LaundryPricedLine[]; coveredGrams: number; totalPaise: Paise } {
  let left = Math.max(0, quotaLeftGrams);
  const lines = items.map((i) => {
    const coveredQty = i.unit === 'KG' ? Math.min(left, i.qty) : 0;
    left -= coveredQty;
    return { ...i, coveredQty, amountPaise: laundryLineAmount(i.unit, i.ratePaise, i.qty - coveredQty) };
  });
  return { lines, coveredGrams: lines.reduce((a, l) => a + l.coveredQty, 0), totalPaise: lines.reduce((a, l) => a + l.amountPaise, 0) };
}

/** Quota left this month: included grams minus grams covered on orders in the period. */
export function laundryQuotaLeft(quotaGrams: number, usedGrams: number): number {
  return Math.max(0, quotaGrams - usedGrams);
}

/** "2.5 kg", "12 kg", "800 g". */
export function formatKg(grams: number): string {
  if (grams < 1000 && grams > 0) return `${grams} g`;
  const kg = Math.round(grams / 100) / 10;
  return `${kg % 1 === 0 ? kg.toFixed(0) : kg.toFixed(1)} kg`;
}

/** Owner types "2.5" kg → grams, rounded to 100 g; null when empty or invalid. */
export function kgToGrams(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d{0,3}(\.\d{0,2})?$/.test(t) || !/\d/.test(t)) return null;
  const g = Math.round(Number(t) * 10) * 100;
  return g > 0 && g <= LAUNDRY_MAX_GRAMS ? g : null;
}

export const laundryDefaultReadyBy = (today: LocalDate): LocalDate => addDays(today, LAUNDRY_DEFAULT_DAYS);

/** Late = still not ready after the promised day. */
export const laundryIsLate = (o: { status: LaundryStatus; readyBy: LocalDate }, today: LocalDate): boolean => o.status === 'RECEIVED' && o.readyBy < today;

export const laundryOrderNo = (n: number): string => `#${n}`;

// ── WhatsApp texts ──────────────────────────────────────────────────────

interface SlipValues {
  business: string;
  name: string;
  orderNo: string;
  pieces: number;
  grams: number;
  totalPaise: Paise;
  coveredGrams: number;
  readyBy: string;
}

function sizeText(pieces: number, grams: number, lang: Language): string {
  const parts: string[] = [];
  if (pieces) parts.push(lang === 'hi' ? `${pieces} कपड़े` : `${pieces} clothes`);
  if (grams) parts.push(formatKg(grams));
  return parts.join(', ');
}

/** Order slip sent when clothes are handed over (LD-2). */
export function laundrySlipText(v: SlipValues, lang: Language = 'en'): string {
  const size = sizeText(v.pieces, v.grams, lang);
  const amount = formatINR(v.totalPaise);
  if (lang === 'hi') {
    return [
      `नमस्ते ${v.name}, ${v.business} में आपका ऑर्डर ${v.orderNo} मिला${size ? ` (${size})` : ''}।`,
      `तैयार होगा: ${v.readyBy}। रकम: ${amount}${v.coveredGrams ? ` (${formatKg(v.coveredGrams)} प्लान में)` : ''}।`,
    ].join(' ');
  }
  return [
    `Hi ${v.name}, ${v.business} received your order ${v.orderNo}${size ? ` (${size})` : ''}.`,
    `Ready by ${v.readyBy}. Amount: ${amount}${v.coveredGrams ? ` (${formatKg(v.coveredGrams)} on your plan)` : ''}.`,
  ].join(' ');
}

/** "Your clothes are ready" (LD-3), with what is due if anything. */
export function laundryReadyText(v: { business: string; name: string; orderNo: string; pieces: number; duePaise: Paise; upiId?: string | null }, lang: Language = 'en'): string {
  const due = v.duePaise > 0 ? formatINR(v.duePaise) : null;
  if (lang === 'hi') {
    return `नमस्ते ${v.name}, ${v.business}: आपका ऑर्डर ${v.orderNo}${v.pieces ? ` (${v.pieces} कपड़े)` : ''} तैयार है।${due ? ` बाकी: ${due}।${v.upiId ? ` UPI: ${v.upiId}।` : ''}` : ''} धन्यवाद!`;
  }
  return `Hi ${v.name}, ${v.business}: your order ${v.orderNo}${v.pieces ? ` (${v.pieces} clothes)` : ''} is ready.${due ? ` Due: ${due}.${v.upiId ? ` UPI: ${v.upiId}.` : ''}` : ''} Thank you!`;
}
