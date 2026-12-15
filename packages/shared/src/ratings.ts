import { z } from 'zod';
import { diffDays, type LocalDate } from './dates';
import type { StayStatus } from './enums';

/**
 * PG ratings by verified residents. Only someone the owner's own app shows as having stayed can
 * rate: the owner sends a private link per stay (after 30 days, or at check-out), the student rates
 * on the website without logging in. Ratings show publicly only once a PG has a few of them, so
 * nobody can tell who wrote which one.
 */

export const RATING_CATEGORIES = ['HYGIENE', 'FOOD', 'SAFETY', 'STUDY', 'MAINTENANCE', 'VALUE'] as const;
export type RatingCategory = (typeof RATING_CATEGORIES)[number];

/** Food is optional: many PGs serve none. */
export const OPTIONAL_RATING_CATEGORIES: readonly RatingCategory[] = ['FOOD'];

/** A resident can be asked after this many days, or once checked out. */
export const RATING_MIN_STAY_DAYS = 30;

/** A PG's ratings are shown (to the public and to the owner) only from this many. */
export const RATING_MIN_TO_SHOW = 3;

export const RATING_COMMENT_MAX = 600;
export const RATING_REPLY_MAX = 600;

const score = z.number().int().min(1).max(5);

/** PUT /public/ratings/:token — the resident's scores, 1–5 each. */
export const ratingSubmitSchema = z.object({
  scores: z.object({
    HYGIENE: score,
    FOOD: score.nullable().default(null),
    SAFETY: score,
    STUDY: score,
    MAINTENANCE: score,
    VALUE: score,
  }),
  comment: z.string().trim().max(RATING_COMMENT_MAX).default(''),
});
export type RatingSubmitInput = z.infer<typeof ratingSubmitSchema>;
export type RatingScores = RatingSubmitInput['scores'];

/** PUT /ratings/:id/reply (Owner) — one public reply per review; empty removes it. */
export const ratingReplySchema = z.object({ reply: z.string().trim().max(RATING_REPLY_MAX) });
export type RatingReplyInput = z.infer<typeof ratingReplySchema>;

/** POST /admin/ratings/:id/hide (platform admin) — a reason is required. */
export const ratingHideSchema = z.object({ note: z.string().trim().min(3).max(300) });
export type RatingHideInput = z.infer<typeof ratingHideSchema>;

export type RatingEligibility = 'OK' | 'TOO_SOON';

/** Can this stay be asked for a rating today? Checked-out stays always; others after 30 days. */
export function ratingEligibility(stay: { status: StayStatus; checkInDate: LocalDate }, today: LocalDate): RatingEligibility {
  if (stay.status === 'CLOSED') return 'OK';
  return diffDays(stay.checkInDate, today) >= RATING_MIN_STAY_DAYS ? 'OK' : 'TOO_SOON';
}

/** One review's overall score: the mean of the categories it rated, to one decimal. */
export function overallScore(scores: Partial<Record<RatingCategory, number | null>>): number {
  const vals = RATING_CATEGORIES.map((c) => scores[c]).filter((v): v is number => typeof v === 'number');
  if (vals.length === 0) return 0;
  return Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
}

export interface RatingSummary {
  count: number;
  /** Mean of the reviews' overall scores, one decimal. */
  average: number;
  /** Per category mean, one decimal; null when nobody rated it (food at a no-food PG). */
  categories: Record<RatingCategory, number | null>;
}

/** Summary of visible reviews; null below RATING_MIN_TO_SHOW so single reviews cannot be traced. */
export function summarizeRatings(reviews: readonly RatingScores[]): RatingSummary | null {
  if (reviews.length < RATING_MIN_TO_SHOW) return null;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const categories = {} as Record<RatingCategory, number | null>;
  for (const c of RATING_CATEGORIES) {
    const vals = reviews.map((r) => r[c]).filter((v): v is number => typeof v === 'number');
    categories[c] = vals.length ? round1(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
  }
  const overall = reviews.map((r) => overallScore(r));
  return { count: reviews.length, average: round1(overall.reduce((s, v) => s + v, 0) / overall.length), categories };
}

/**
 * Search rank points for ratings, added after vacancy (which always wins). A Bayesian mean pulls
 * a PG with few reviews towards 3.5, so three 5-star reviews do not beat thirty 4.6-star ones.
 */
export function ratingRankPoints(summary: Pick<RatingSummary, 'count' | 'average'> | null): number {
  if (!summary) return 0;
  const prior = 3.5;
  const weight = 5;
  const mean = (summary.average * summary.count + prior * weight) / (summary.count + weight);
  return Math.round((mean - prior) * 60 + Math.min(summary.count, 20) * 2);
}

/** "Verified resident · Dec 2026" label month, from the submission date. */
export function ratingMonthLabel(date: LocalDate): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [y, m] = date.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}
