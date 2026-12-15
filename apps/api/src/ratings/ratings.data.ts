import { overallScore, ratingMonthLabel, summarizeRatings, type RatingScores, type RatingSummary } from '@pgos/shared';
import type { PropertyRating } from '@prisma/client';
import { toISTDate } from '@pgos/shared';
import type { Tx } from '../prisma/prisma.service';

export function scoresOf(r: Pick<PropertyRating, 'hygiene' | 'food' | 'safety' | 'study' | 'maintenance' | 'value'>): RatingScores {
  return { HYGIENE: r.hygiene ?? 0, FOOD: r.food ?? null, SAFETY: r.safety ?? 0, STUDY: r.study ?? 0, MAINTENANCE: r.maintenance ?? 0, VALUE: r.value ?? 0 };
}

/** A review as the public (and the owner) see it: no name, no stay, only the month. */
export function publicReview(r: PropertyRating) {
  const scores = scoresOf(r);
  return {
    id: r.id,
    overall: overallScore(scores),
    scores,
    comment: r.comment,
    month: ratingMonthLabel(toISTDate(r.submittedAt!)),
    ownerReply: r.ownerReply,
  };
}

export interface PropertyRatings {
  summary: RatingSummary | null;
  reviews: ReturnType<typeof publicReview>[];
}

/**
 * Visible ratings (submitted, not hidden) for any number of properties in one query. Below the
 * minimum the summary is null and no review is returned, so a single resident cannot be traced.
 */
export async function loadRatings(tx: Tx, propertyIds: readonly string[], reviewsPerProperty = 0): Promise<Map<string, PropertyRatings>> {
  const out = new Map<string, PropertyRatings>();
  if (propertyIds.length === 0) return out;
  const rows = await tx.propertyRating.findMany({
    where: { propertyId: { in: [...new Set(propertyIds)] }, submittedAt: { not: null }, hiddenAt: null },
    orderBy: { submittedAt: 'desc' },
  });
  const byProperty = new Map<string, PropertyRating[]>();
  for (const r of rows) byProperty.set(r.propertyId, [...(byProperty.get(r.propertyId) ?? []), r]);
  for (const id of propertyIds) {
    const list = byProperty.get(id) ?? [];
    const summary = summarizeRatings(list.map(scoresOf));
    out.set(id, { summary, reviews: summary ? list.slice(0, reviewsPerProperty).map(publicReview) : [] });
  }
  return out;
}
