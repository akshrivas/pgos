import { z } from 'zod';
import { isLocalDate } from './dates';
import { GENDER_TYPES } from './enums';
import { normalizeIndianPhone } from './whatsapp';

/**
 * Public listings: an owner publishes a property so students and parents can find it on the
 * customer website. Vacancy and rent are never typed in; they come live from the room grid,
 * which is what makes these listings trustworthy.
 */

export const LISTING_AMENITIES = [
  'WIFI',
  'AC',
  'FOOD',
  'LAUNDRY',
  'HOUSEKEEPING',
  'POWER_BACKUP',
  'CCTV',
  'WARDEN',
  'RO_WATER',
  'HOT_WATER',
  'STUDY_ROOM',
  'GYM',
  'PARKING',
  'LIFT',
] as const;
export type ListingAmenity = (typeof LISTING_AMENITIES)[number];

export const FOOD_OPTIONS = ['NONE', 'VEG', 'VEG_NONVEG'] as const;

/** Search orders on the website. RECOMMENDED = free beds, then rating, completeness, freshness. */
export const LISTING_SORTS = ['RECOMMENDED', 'RENT_ASC', 'RENT_DESC', 'RATING', 'FREE_BEDS'] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];
export type FoodOption = (typeof FOOD_OPTIONS)[number];

/** Platform review of a public listing or partner: only APPROVED ones are public. */
export const REVIEW_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const ENQUIRY_STATUSES = ['NEW', 'CONTACTED', 'CLOSED'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const indianPhoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalizeIndianPhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'PHONE_INVALID' });
      return z.NEVER;
    }
    return p;
  });

export const httpsUrlSchema = z.string().trim().url().refine((u) => u.startsWith('https://'), { message: 'URL_INVALID' });

/** PUT /properties/:id/listing (Owner). */
export const listingUpdateSchema = z.object({
  published: z.boolean(),
  locality: z.string().trim().max(80).default(''),
  headline: z.string().trim().max(120).default(''),
  description: z.string().trim().max(2000).default(''),
  food: z.enum(FOOD_OPTIONS).default('NONE'),
  amenities: z.array(z.enum(LISTING_AMENITIES)).max(LISTING_AMENITIES.length).default([]),
  /** "Allen Samarth – 400 m", one line each. */
  nearby: z.array(z.string().trim().min(2).max(80)).max(10).default([]),
  rules: z.string().trim().max(1000).default(''),
  contactPhone: indianPhoneSchema,
  photos: z.array(httpsUrlSchema).max(12).default([]),
  mapUrl: httpsUrlSchema.nullable().default(null),
});
export type ListingUpdateInput = z.infer<typeof listingUpdateSchema>;

/** GET /public/listings — the customer search. */
export const publicSearchSchema = z.object({
  city: z.string().trim().min(2).max(60),
  q: z.string().trim().max(60).optional(),
  gender: z.enum(GENDER_TYPES).optional(),
  maxRentPaise: z.coerce.number().int().positive().optional(),
  sharing: z.coerce.number().int().min(1).max(6).optional(),
  ac: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  food: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  vacantOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** Only PGs checked in person by the platform team. */
  verified: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** Minimum resident rating (PGs with fewer than three ratings have none and are left out). */
  minRating: z.coerce.number().min(1).max(5).optional(),
  /** Comma-separated amenities, all required: "WIFI,LAUNDRY". Unknown names are refused. */
  amenities: z
    .string()
    .trim()
    .max(200)
    .transform((v, ctx) => {
      const list = v.split(',').map((a) => a.trim().toUpperCase()).filter(Boolean);
      const bad = list.filter((a) => !(LISTING_AMENITIES as readonly string[]).includes(a));
      if (bad.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'AMENITY_INVALID' });
        return z.NEVER;
      }
      return [...new Set(list)] as ListingAmenity[];
    })
    .optional(),
  sort: z.enum(LISTING_SORTS).default('RECOMMENDED'),
});
export type PublicSearchInput = z.infer<typeof publicSearchSchema>;

/**
 * Free-text search: every word must appear somewhere in the text (name, area, address, nearby).
 * "allen coral" finds a PG near Allen in Coral Park; case and extra spaces do not matter.
 */
export function matchesQuery(haystack: readonly (string | null | undefined)[], q: string | undefined): boolean {
  const words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = haystack.filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** POST /public/listings/:slug/enquiries — a student or parent asks about a PG. */
export const enquiryCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: indianPhoneSchema,
  message: z.string().trim().max(500).optional(),
  /** The student agrees to share their number with this PG (Marketplace FSD §9). */
  consent: z.literal(true, { errorMap: () => ({ message: 'CONSENT_REQUIRED' }) }),
  moveIn: z.string().refine(isLocalDate, { message: 'DATE_INVALID' }).optional(),
  sharing: z.number().int().min(1).max(6).optional(),
  /** A tenant's referral code from a shared link; ignored unless it belongs to this PG. */
  referralCode: z.string().trim().max(16).optional(),
});
export type EnquiryCreateInput = z.infer<typeof enquiryCreateSchema>;

export const enquiryUpdateSchema = z.object({ status: z.enum(ENQUIRY_STATUSES) });
export type EnquiryUpdateInput = z.infer<typeof enquiryUpdateSchema>;

/** Enquiries one phone number may send to one property in 24 hours. */
export const ENQUIRY_LIMIT_PER_DAY = 3;

/** "Sai Shree PG", "Kota" → "sai-shree-pg-kota". */
export function listingSlug(name: string, city: string): string {
  const base = `${name} ${city}`
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'pg';
}

/** One room as the listing sees it: its sharing, rent per person, AC, and how many places are free. */
export interface ListingRoom {
  sharing: number;
  /** Rent per person (BED billing) or for the whole room (ROOM billing). */
  rentPaise: number;
  wholeRoom: boolean;
  ac: boolean;
  totalBeds: number;
  vacantBeds: number;
}

export interface SharingOption {
  sharing: number;
  fromRentPaise: number;
  vacantBeds: number;
  ac: boolean;
}

export interface ListingSummary {
  vacantBeds: number;
  totalBeds: number;
  minRentPaise: number | null;
  maxRentPaise: number | null;
  hasAc: boolean;
  options: SharingOption[];
}

/** Per-person monthly rent for a room: a whole-room price is shared by its occupants. */
function perPerson(r: ListingRoom): number {
  return r.wholeRoom ? Math.round(r.rentPaise / Math.max(1, r.sharing)) : r.rentPaise;
}

/** Live summary from the room grid: free beds, rent range and options by sharing (AC and non-AC apart). */
export function summarizeListing(rooms: readonly ListingRoom[]): ListingSummary {
  const priced = rooms.filter((r) => r.rentPaise > 0);
  const rents = priced.map(perPerson);
  const byKey = new Map<string, SharingOption>();
  for (const r of priced) {
    const key = `${r.sharing}-${r.ac}`;
    const o = byKey.get(key) ?? { sharing: r.sharing, fromRentPaise: perPerson(r), vacantBeds: 0, ac: r.ac };
    o.fromRentPaise = Math.min(o.fromRentPaise, perPerson(r));
    o.vacantBeds += r.vacantBeds;
    byKey.set(key, o);
  }
  return {
    vacantBeds: rooms.reduce((s, r) => s + r.vacantBeds, 0),
    totalBeds: rooms.reduce((s, r) => s + r.totalBeds, 0),
    minRentPaise: rents.length ? Math.min(...rents) : null,
    maxRentPaise: rents.length ? Math.max(...rents) : null,
    hasAc: rooms.some((r) => r.ac),
    options: [...byKey.values()].sort((a, b) => a.sharing - b.sharing || Number(a.ac) - Number(b.ac)),
  };
}

/** Does a room count as AC? Rooms carry free-text amenities ("AC", "Air conditioned"). */
export function isAcRoom(amenities: readonly string[]): boolean {
  return amenities.some((a) => /\b(ac|a\.c\.|air.?condition)/i.test(a));
}

export interface RankInput {
  vacantBeds: number;
  photos: number;
  hasDescription: boolean;
  nearby: number;
  amenities: number;
  /** Days since the owner last updated the listing or the grid changed. */
  daysSinceUpdate: number;
}

/**
 * Search order. Every listing has live availability (it comes from the owner's app), so ranking
 * rewards what helps a student decide: free beds first, then a complete listing, then freshness.
 */
export function listingScore(i: RankInput): number {
  const vacancy = i.vacantBeds > 0 ? 1000 + Math.min(i.vacantBeds, 20) * 5 : 0;
  const completeness = Math.min(i.photos, 6) * 20 + (i.hasDescription ? 40 : 0) + Math.min(i.nearby, 3) * 10 + Math.min(i.amenities, 8) * 5;
  const freshness = Math.max(0, 60 - i.daysSinceUpdate);
  return vacancy + completeness + freshness;
}
