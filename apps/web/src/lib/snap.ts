import type { ListingCardData, ListingDetail } from './api';
import type { PgSnap } from './saved';

/** The small card snapshot kept for Saved and Recently viewed. */
export function snapOf(l: ListingCardData | ListingDetail): PgSnap {
  const rating = 'rating' in l ? l.rating : l.ratings ? { average: l.ratings.average, count: l.ratings.count } : null;
  const photo = 'photo' in l ? l.photo : (l.photos[0] ?? null);
  return {
    slug: l.slug,
    name: l.name,
    where: [l.locality, l.city].filter(Boolean).join(', '),
    photo,
    rentPaise: l.summary.minRentPaise,
    freeBeds: l.summary.vacantBeds,
    rating: rating?.average ?? null,
    ratingCount: rating?.count ?? 0,
    verified: l.verified,
  };
}
