import { z } from 'zod';
import { isLocalDate } from './dates';
import { BILLING_MODES, GENDER_TYPES, LANGUAGES, ROLES } from './enums';
import { propertySettingsSchema } from './settings';
import { normalizeIndianPhone, TEMPLATE_KINDS } from './whatsapp';

/**
 * Request schemas shared by the API (validation pipe) and the app
 * (React Hook Form resolver), so both enforce the same rules (FSD §3).
 */

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const normalized = normalizeIndianPhone(v);
    if (!normalized) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'PHONE_INVALID' });
      return z.NEVER;
    }
    return normalized;
  });

export const localDateSchema = z.string().refine(isLocalDate, { message: 'DATE_INVALID' });
export const paiseSchema = z.number().int().nonnegative();
export const positivePaiseSchema = z.number().int().positive();
export const uuidSchema = z.string().uuid();

// ── Auth (FR-1.1, FR-1.5) ────────────────────────────────────────────────
export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_LOCK_SECONDS = 15 * 60;
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;

export const otpSendSchema = z.object({ phone: phoneSchema });
export type OtpSendInput = z.infer<typeof otpSendSchema>;

export const otpVerifySchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, 'OTP_FORMAT'),
  deviceId: z.string().min(1).max(100).optional(),
  /** Pick an organisation when the user belongs to several. */
  orgId: uuidSchema.optional(),
});
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(20),
  orgId: uuidSchema.optional(),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

// ── Onboarding (FR-1.2, FR-1.3) ──────────────────────────────────────────
export const upiIdSchema = z
  .string()
  .trim()
  .regex(/^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/, 'UPI_INVALID');

export const propertyCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().max(300).default(''),
  city: z.string().trim().max(100).default(''),
  genderType: z.enum(GENDER_TYPES),
  upiId: upiIdSchema.optional(),
  upiName: z.string().trim().max(100).optional(),
  receiptPrefix: z
    .string()
    .trim()
    .regex(/^[A-Z0-9]{1,5}$/, 'PREFIX_INVALID')
    .optional(),
  settings: propertySettingsSchema.partial().optional(),
});
export type PropertyCreateInput = z.infer<typeof propertyCreateSchema>;

export const propertyUpdateSchema = propertyCreateSchema.omit({ settings: true }).partial();
export type PropertyUpdateInput = z.infer<typeof propertyUpdateSchema>;

export const onboardingSchema = z.object({
  name: z.string().trim().min(1).max(100),
  language: z.enum(LANGUAGES),
  orgName: z.string().trim().min(2).max(100),
  property: propertyCreateSchema,
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

// ── Org and team (FR-1.4) ────────────────────────────────────────────────
export const orgUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  language: z.enum(LANGUAGES).optional(),
  receiptFooter: z.string().max(200).optional(),
});
export type OrgUpdateInput = z.infer<typeof orgUpdateSchema>;

export const inviteCreateSchema = z.object({
  phone: phoneSchema,
  role: z.enum(ROLES).default('MANAGER'),
  propertyIds: z.array(uuidSchema).default([]),
  expenseLimitPaise: paiseSchema.nullable().default(null),
});
export type InviteCreateInput = z.infer<typeof inviteCreateSchema>;

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  language: z.enum(LANGUAGES).optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

// ── Rooms and beds (FR-2.2, FR-2.3) ──────────────────────────────────────
export const roomBulkCreateSchema = z
  .object({
    from: z.string().trim().min(1).max(10),
    to: z.string().trim().min(1).max(10),
    sharing: z.number().int().min(1).max(6),
    billingMode: z.enum(BILLING_MODES),
    /** BED mode: rent per bed. ROOM mode: rent for the whole room. */
    rentPaise: positivePaiseSchema,
    floorLabel: z.string().trim().max(30).optional(),
    buildingLabel: z.string().trim().max(30).optional(),
    amenities: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  });
export type RoomBulkCreateInput = z.infer<typeof roomBulkCreateSchema>;

/** Simple room setup: several groups saved together (all or nothing). */
export const roomGroupsCreateSchema = z.object({ groups: z.array(roomBulkCreateSchema).min(1).max(20) });
export type RoomGroupsCreateInput = z.infer<typeof roomGroupsCreateSchema>;

export const roomUpdateSchema = z.object({
  number: z.string().trim().min(1).max(10).optional(),
  sharing: z.number().int().min(1).max(6).optional(),
  billingMode: z.enum(BILLING_MODES).optional(),
  roomRentPaise: positivePaiseSchema.nullable().optional(),
  floorLabel: z.string().trim().max(30).nullable().optional(),
  buildingLabel: z.string().trim().max(30).nullable().optional(),
  amenities: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  /** BED billing: new rent for every bed in the room (new stays only; current tenants keep theirs). */
  bedRentPaise: positivePaiseSchema.optional(),
});
export type RoomUpdateInput = z.infer<typeof roomUpdateSchema>;

export const bedUpdateSchema = z.object({
  bedRentPaise: positivePaiseSchema.optional(),
  status: z.enum(['ACTIVE', 'BLOCKED']).optional(),
});
export type BedUpdateInput = z.infer<typeof bedUpdateSchema>;

// ── Message templates (FR-10.5) ──────────────────────────────────────────
export const templateUpdateSchema = z.object({
  kind: z.enum(TEMPLATE_KINDS),
  language: z.enum(LANGUAGES),
  /** null resets to the default text. */
  text: z.string().trim().min(5).max(1000).nullable(),
});
export type TemplateUpdateInput = z.infer<typeof templateUpdateSchema>;
