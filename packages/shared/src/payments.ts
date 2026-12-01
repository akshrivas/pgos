import { z } from 'zod';
import { isLocalDate, type LocalDate } from './dates';
import { USER_PAYMENT_METHODS } from './enums';
import { formatINR, type Paise } from './money';
import { MESSAGE_RECIPIENTS } from './whatsapp';

/** Payments, one-off charges and receipts (FSD §5.4–5.6). */

const localDate = z.string().refine(isLocalDate, { message: 'DATE_INVALID' });

/** FR-5.1: tenant → amount (pre-filled with the balance) → method → Save. */
export const paymentCreateSchema = z.object({
  stayId: z.string().uuid(),
  amountPaise: z.number().int().positive({ message: 'AMOUNT_INVALID' }),
  method: z.enum(USER_PAYMENT_METHODS),
  /** DUES settles charges; DEPOSIT goes to the deposit ledger, never to income (FR-6.2). */
  purpose: z.enum(['DUES', 'DEPOSIT']).default('DUES'),
  reference: z.string().trim().max(100).optional(),
  /** Defaults to now; a past date lets owners record cash taken earlier. */
  receivedOn: localDate.optional(),
});
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

/** §6.6: a reversal needs a reason and is Owner-only. */
export const reverseSchema = z.object({ reason: z.string().trim().min(3, { message: 'REASON_REQUIRED' }).max(300) });
export type ReverseInput = z.infer<typeof reverseSchema>;

/** FR-4.4: one-off charge or discount (Owner only for discounts). */
export const chargeCreateSchema = z.object({
  kind: z.enum(['ELECTRICITY', 'EXTRA', 'DISCOUNT']),
  /** Always positive; a DISCOUNT is stored negative. */
  amountPaise: z.number().int().positive({ message: 'AMOUNT_INVALID' }),
  dueDate: localDate,
  note: z.string().trim().min(2).max(200),
});
export type ChargeCreateInput = z.infer<typeof chargeCreateSchema>;

export const paymentListQuerySchema = z.object({
  from: localDate.optional(),
  to: localDate.optional(),
  /** Collected by this user (FR-5.8 "Collected by manager"). */
  by: z.string().uuid().optional(),
  propertyId: z.string().uuid().optional(),
});
export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;

export const messageComposeSchema = z.object({
  kind: z.enum(['RENT_REMINDER', 'RECEIPT', 'ABSENCE']),
  stayId: z.string().uuid(),
  paymentId: z.string().uuid().optional(),
  /** ABSENCE: the roll-call date the tenant was absent. */
  date: localDate.optional(),
  /** GUARDIAN sends to the parent's number (the tenant's emergency contact). */
  to: z.enum(MESSAGE_RECIPIENTS).default('TENANT'),
});
export type MessageComposeInput = z.infer<typeof messageComposeSchema>;

export const messageLogSchema = z.object({
  kind: z.enum(['RENT_REMINDER', 'RECEIPT', 'VACANCY_SHARE', 'SETTLEMENT', 'ABSENCE']),
  stayId: z.string().uuid().optional(),
  propertyId: z.string().uuid().optional(),
});
export type MessageLogInput = z.infer<typeof messageLogSchema>;

/** Public receipt link (FR-5.4): long random token, no login. */
export function receiptUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/$/, '')}/r/${token}`;
}

/** "Rent for 12 Mar – 11 Apr" style period text used on receipts and reminders. */
export function periodLabel(start: LocalDate | null, end: LocalDate | null, fmt: (d: LocalDate) => string): string {
  return start && end ? `${fmt(start)} – ${fmt(end)}` : '';
}

/** Balance shown to tenants: "₹3,000 due" or "₹2,000 advance". */
export function balanceText(balance: Paise): string {
  if (balance > 0) return `${formatINR(balance)} due`;
  if (balance < 0) return `${formatINR(-balance)} advance`;
  return 'Nil';
}
