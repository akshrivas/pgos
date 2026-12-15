import { z } from 'zod';
import { REVIEW_STATUSES, httpsUrlSchema, indianPhoneSchema, listingSlug } from './listings';

/**
 * Partners: the services a student in a PG town needs besides a bed — mess, tiffin, laundry,
 * library, transport, everyday essentials. A partner applies on the website, a platform admin
 * approves, and the partner then manages the listing from the app with the same phone.
 */

export const PARTNER_CATEGORIES = ['MESS', 'TIFFIN', 'LAUNDRY', 'LIBRARY', 'TRANSPORT', 'ESSENTIALS', 'OTHER'] as const;
export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number];

export const PRICE_UNITS = ['MONTH', 'DAY', 'MEAL', 'KG', 'TRIP', 'ITEM'] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];

/** The usual price unit for a category, used as the form's default. */
export const DEFAULT_PRICE_UNIT: Record<PartnerCategory, PriceUnit> = {
  MESS: 'MONTH',
  TIFFIN: 'MONTH',
  LAUNDRY: 'KG',
  LIBRARY: 'MONTH',
  TRANSPORT: 'MONTH',
  ESSENTIALS: 'ITEM',
  OTHER: 'MONTH',
};

const rupeesToPaise = z
  .number()
  .int()
  .min(0)
  .max(10_000_000_00)
  .nullable()
  .default(null);

/** POST /public/partners/apply — "Become a partner" on the website, no login. */
export const partnerApplySchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  contactName: z.string().trim().min(2).max(80),
  phone: indianPhoneSchema,
  category: z.enum(PARTNER_CATEGORIES),
  city: z.string().trim().min(2).max(60),
  locality: z.string().trim().max(80).default(''),
  description: z.string().trim().max(2000).default(''),
  priceFromPaise: rupeesToPaise,
  priceUnit: z.enum(PRICE_UNITS).default('MONTH'),
  consent: z.literal(true, { errorMap: () => ({ message: 'CONSENT_REQUIRED' }) }),
});
export type PartnerApplyInput = z.infer<typeof partnerApplySchema>;

/** PUT /partner/:id (the partner) and PUT /admin/partners/:id (platform admin). */
export const partnerUpdateSchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  contactName: z.string().trim().min(2).max(80),
  category: z.enum(PARTNER_CATEGORIES),
  city: z.string().trim().min(2).max(60),
  locality: z.string().trim().max(80).default(''),
  headline: z.string().trim().max(120).default(''),
  description: z.string().trim().max(2000).default(''),
  priceFromPaise: rupeesToPaise,
  priceUnit: z.enum(PRICE_UNITS).default('MONTH'),
  /** "Lunch 12–2, dinner 8–10". */
  timings: z.string().trim().max(200).default(''),
  /** What is on offer, one line each: "2 meals a day – ₹3,200/month". */
  offerings: z.array(z.string().trim().min(2).max(100)).max(12).default([]),
  photos: z.array(httpsUrlSchema).max(12).default([]),
  mapUrl: httpsUrlSchema.nullable().default(null),
  contactPhone: indianPhoneSchema,
  available: z.boolean().default(true),
});
export type PartnerUpdateInput = z.infer<typeof partnerUpdateSchema>;

/** GET /public/partners */
/** Service directory orders. Price sorts compare within one category (units differ across them). */
export const PARTNER_SORTS = ['RECOMMENDED', 'PRICE_ASC', 'PRICE_DESC', 'NEWEST'] as const;
export type PartnerSort = (typeof PARTNER_SORTS)[number];

const flag = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

export const partnerSearchSchema = z.object({
  city: z.string().trim().min(2).max(60),
  category: z.enum(PARTNER_CATEGORIES).optional(),
  q: z.string().trim().max(60).optional(),
  /** Only those checked in person by the platform team. */
  verified: flag,
  /** Only those taking new customers now. */
  available: flag,
  sort: z.enum(PARTNER_SORTS).default('RECOMMENDED'),
});
export type PartnerSearchInput = z.infer<typeof partnerSearchSchema>;

/** POST /public/partners/:slug/enquiries */
export const partnerEnquirySchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: indianPhoneSchema,
  message: z.string().trim().max(500).optional(),
  consent: z.literal(true, { errorMap: () => ({ message: 'CONSENT_REQUIRED' }) }),
});
export type PartnerEnquiryInput = z.infer<typeof partnerEnquirySchema>;

/** Applications one phone may send in 24 hours. */
export const PARTNER_APPLY_LIMIT_PER_DAY = 3;

/** Platform admin decision on a PG listing or a partner. */
export const reviewDecisionSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
    /** Shown to the owner or partner; required to reject or suspend. */
    note: z.string().trim().max(500).optional(),
    /** Set only after the team has checked the place in person. */
    verified: z.boolean().optional(),
  })
  .refine((d) => d.status === 'APPROVED' || (d.note?.length ?? 0) >= 3, { message: 'NOTE_REQUIRED', path: ['note'] });
export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>;

export const adminQueueSchema = z.object({ status: z.enum(REVIEW_STATUSES).optional() });

export function partnerSlug(businessName: string, city: string): string {
  return listingSlug(businessName, city);
}

/** "₹3,200 / month" style suffix key for the unit. */
export const PRICE_UNIT_LABEL: Record<PriceUnit, string> = {
  MONTH: 'month',
  DAY: 'day',
  MEAL: 'meal',
  KG: 'kg',
  TRIP: 'trip',
  ITEM: 'item',
};
