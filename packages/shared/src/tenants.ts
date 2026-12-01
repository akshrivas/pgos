import { z } from 'zod';
import { addDays, compareDates, isLocalDate, type LocalDate } from './dates';
import { ID_TYPES, LANGUAGES, type IdType, type StayStatus } from './enums';
import { normalizeIndianPhone } from './whatsapp';

/** Tenants and stays (FSD §5.3). */

/**
 * Fixed consent wording shown next to the checkbox before an ID is saved
 * (FR-3.2, DPDP Act). Stored with the tenant together with the time.
 */
export const ID_CONSENT_TEXT =
  'The tenant agrees that their ID details and photos are stored by the PG owner only for stay management and identity verification, and can be deleted after they leave.';

/** Normalise an ID number for storage: upper-case, no spaces or dashes. */
export function normalizeIdNumber(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

const ID_PATTERNS: Record<IdType, RegExp> = {
  AADHAAR: /^\d{12}$/,
  PAN: /^[A-Z]{5}\d{4}[A-Z]$/,
  DRIVING_LICENCE: /^[A-Z0-9]{8,20}$/,
  PASSPORT: /^[A-Z][0-9]{7}$/,
  OTHER: /^[A-Z0-9/]{4,30}$/,
};

export function isValidIdNumber(type: IdType, value: string): boolean {
  return ID_PATTERNS[type].test(normalizeIdNumber(value));
}

export function idLast4(value: string): string {
  return normalizeIdNumber(value).slice(-4);
}

/** Tenant list filter (FR-3.9): from the tenant's latest stay. */
export type TenantStatus = 'ACTIVE' | 'NOTICE' | 'PAST' | 'NEW';

export function tenantStatus(latestStay: { status: StayStatus } | null): TenantStatus {
  if (!latestStay) return 'NEW';
  if (latestStay.status === 'CLOSED') return 'PAST';
  return latestStay.status;
}

/** Notice (FR-3.7): expected checkout defaults to notice date + notice period. */
export function defaultExpectedCheckout(noticeDate: LocalDate, noticeDays: number): LocalDate {
  return addDays(noticeDate, noticeDays);
}

// ── Schemas ────────────────────────────────────────────────────────────────

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const optionalPhone = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined;
    const p = normalizeIndianPhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'PHONE_INVALID' });
      return z.NEVER;
    }
    return p;
  });

const localDate = z.string().refine(isLocalDate, { message: 'DATE_INVALID' });

export const tenantIdSchema = z
  .object({
    type: z.enum(ID_TYPES),
    number: z.string().trim().min(4).max(40),
    /** The consent checkbox (FR-3.2) must be ticked. */
    consent: z.literal(true, { errorMap: () => ({ message: 'CONSENT_REQUIRED' }) }),
  })
  .superRefine((v, ctx) => {
    if (!isValidIdNumber(v.type, v.number)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['number'], message: 'ID_INVALID' });
  });
export type TenantIdInput = z.infer<typeof tenantIdSchema>;

const tenantFields = {
  name: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const p = normalizeIndianPhone(v);
      if (!p) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'PHONE_INVALID' });
        return z.NEVER;
      }
      return p;
    }),
  altPhone: optionalPhone,
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  occupation: optionalText(100),
  homeAddress: optionalText(300),
  emergencyName: optionalText(100),
  emergencyPhone: optionalPhone,
  language: z.enum(LANGUAGES).optional(),
  notes: optionalText(500),
};

/** FR-3.1 add tenant: name and phone required. FR-3.2 optional ID with consent. */
export const tenantCreateSchema = z.object({ ...tenantFields, id: tenantIdSchema.optional() });
export type TenantCreateInput = z.infer<typeof tenantCreateSchema>;

export const tenantUpdateSchema = z.object(tenantFields).partial().extend({ id: tenantIdSchema.optional() });
export type TenantUpdateInput = z.infer<typeof tenantUpdateSchema>;

export const TENANT_LIST_FILTERS = ['ACTIVE', 'NOTICE', 'PAST', 'ALL'] as const;
export const tenantListQuerySchema = z.object({
  q: z.string().trim().max(50).optional(),
  status: z.enum(TENANT_LIST_FILTERS).default('ALL'),
  propertyId: z.string().uuid().optional(),
});
export type TenantListQuery = z.infer<typeof tenantListQuerySchema>;

/** FR-3.3 check-in. ROOM billing rooms take no bedId (the stay holds the whole room). */
export const checkInSchema = z.object({
  tenantId: z.string().uuid(),
  roomId: z.string().uuid(),
  bedId: z.string().uuid().nullable().default(null),
  checkInDate: localDate,
  rentPaise: z.number().int().positive(),
  /** Omit to use the property deposit rule (FR-6.1). */
  depositAgreedPaise: z.number().int().nonnegative().optional(),
  /** One-time fee at check-in; omit to use the property setting (none for a back-dated existing tenant). */
  checkInFeePaise: z.number().int().nonnegative().optional(),
  otherOccupants: z.array(z.string().trim().min(1).max(100)).max(5).default([]),
});
export type CheckInInput = z.infer<typeof checkInSchema>;

/** FR-3.5 bed transfer. */
export const transferSchema = z.object({
  roomId: z.string().uuid(),
  bedId: z.string().uuid().nullable().default(null),
  date: localDate,
  /** Defaults to the new bed's (or room's) rent. */
  rentPaise: z.number().int().positive().optional(),
});
export type TransferInput = z.infer<typeof transferSchema>;

/** FR-3.6 rent change: applies from the next charge generated. */
export const rentChangeSchema = z.object({
  rentPaise: z.number().int().positive(),
  effectiveDate: localDate,
});
export type RentChangeInput = z.infer<typeof rentChangeSchema>;

/** FR-3.7 notice. */
export const noticeSchema = z
  .object({
    noticeDate: localDate,
    expectedCheckoutDate: localDate.optional(),
  })
  .refine((v) => !v.expectedCheckoutDate || compareDates(v.expectedCheckoutDate, v.noticeDate) >= 0, {
    path: ['expectedCheckoutDate'],
    message: 'DATE_INVALID',
  });
export type NoticeInput = z.infer<typeof noticeSchema>;
