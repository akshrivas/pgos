import { z } from 'zod';
import { isLocalDate } from './dates';
import { ATTENDANCE_STATUSES, EXPENSE_CATEGORIES, USER_PAYMENT_METHODS } from './enums';

/** Expenses (FSD §5.7), check-out (§5.3 FR-3.8, §6.5), reports (§5.9), activity (§5.11). */

const localDate = z.string().refine(isLocalDate, { message: 'DATE_INVALID' });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'MONTH_INVALID');

/** FR-7.1 */
export const expenseCreateSchema = z.object({
  propertyId: z.string().uuid(),
  category: z.enum(EXPENSE_CATEGORIES),
  amountPaise: z.number().int().positive({ message: 'AMOUNT_INVALID' }),
  spentOn: localDate,
  method: z.enum(USER_PAYMENT_METHODS),
  note: z.string().trim().max(200).optional(),
});
export type ExpenseCreateInput = z.infer<typeof expenseCreateSchema>;

export const expenseListQuerySchema = z.object({ month, propertyId: z.string().uuid().optional() });
export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;

export const DEDUCTION_KINDS = ['DAMAGE', 'SHORT_NOTICE', 'OTHER'] as const;

/** FR-3.8 / §6.5 check-out: the Owner confirms (and may edit) the proposed deductions. */
export const checkoutSchema = z.object({
  checkoutDate: localDate,
  deductions: z
    .array(
      z.object({
        kind: z.enum(DEDUCTION_KINDS),
        note: z.string().trim().min(2).max(200),
        amountPaise: z.number().int().positive(),
      }),
    )
    .max(20)
    .default([]),
  /** How the deposit refund is paid back. */
  refundMethod: z.enum(USER_PAYMENT_METHODS).default('UPI'),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const settlementPreviewQuerySchema = z.object({ checkoutDate: localDate });

export const monthlyReportQuerySchema = z.object({ month, propertyId: z.string().uuid().optional() });
export type MonthlyReportQuery = z.infer<typeof monthlyReportQuerySchema>;

export const auditQuerySchema = z.object({
  userId: z.string().uuid().optional(),
  entity: z.string().max(40).optional(),
  from: localDate.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const pushTokenSchema = z.object({ token: z.string().min(10).max(200) });

/** "2026-11" → { start: "2026-11-01", end: "2026-11-30" }. */
export function monthRange(m: string): { start: string; end: string } {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { start: `${m}-01`, end: `${m}-${String(last).padStart(2, '0')}` };
}

export function shiftMonth(m: string, delta: number): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const idx = y * 12 + (mo - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

// ── Attendance / roll call ───────────────────────────────────────────────
export const attendanceQuerySchema = z.object({
  propertyId: z.string().uuid(),
  date: z.string().refine(isLocalDate, { message: 'DATE_INVALID' }),
});
export type AttendanceQuery = z.infer<typeof attendanceQuerySchema>;

export const attendanceSaveSchema = attendanceQuerySchema.extend({
  marks: z
    .array(z.object({ stayId: z.string().uuid(), status: z.enum(ATTENDANCE_STATUSES) }))
    .min(1)
    .max(1000),
});
export type AttendanceSaveInput = z.infer<typeof attendanceSaveSchema>;
