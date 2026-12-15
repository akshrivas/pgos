import { z } from 'zod';

/**
 * "Bring a friend" referrals (FR-REF). A tenant shares a link from their PG; a friend who enquires
 * through it and later checks in earns the tenant the reward the property sets
 * (`referralRewardPaise`, 0 = off). The reward is an Owner-confirmed DISCOUNT charge on the
 * referrer's stay, so it lowers their next rent through the normal append-only ledger.
 * Rewards are given only for a check-in, never for an enquiry, at most once per new tenant,
 * and never to the new tenant themself.
 */

export const REFERRAL_STATUSES = ['ENQUIRED', 'JOINED', 'REWARDED', 'DECLINED'] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

/** Short codes for links: no 0/O/1/I/L so they read well aloud. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const REFERRAL_CODE_LENGTH = 8;

/** A random referral code from the given random bytes (one byte per character). */
export function referralCodeFrom(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) out += CODE_ALPHABET[(bytes[i] ?? 0) % CODE_ALPHABET.length];
  return out;
}

export const referralCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${CODE_ALPHABET}]{${REFERRAL_CODE_LENGTH}}$`), 'REFERRAL_CODE_INVALID');

/** POST /referrals — the owner records a referral by hand (a friend who walked in). */
export const referralCreateSchema = z.object({
  referrerStayId: z.string().uuid(),
  referredStayId: z.string().uuid(),
});
export type ReferralCreateInput = z.infer<typeof referralCreateSchema>;

/** POST /referrals/:id/reward — Owner only; defaults to the amount set when the friend joined. */
export const referralRewardSchema = z.object({
  amountPaise: z.number().int().positive().max(10_000_000).optional(),
});
export type ReferralRewardInput = z.infer<typeof referralRewardSchema>;

/** POST /referrals/:id/decline — Owner only, with a reason. */
export const referralDeclineSchema = z.object({ note: z.string().trim().min(3).max(300) });
export type ReferralDeclineInput = z.infer<typeof referralDeclineSchema>;

/** Same person? Phones compared on their last 10 digits. */
export function samePhone(a: string, b: string): boolean {
  const d = (s: string) => s.replace(/\D/g, '').slice(-10);
  return d(a).length === 10 && d(a) === d(b);
}

