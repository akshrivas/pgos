import type { FoodOption, GenderType, ListingAmenity, ListingSummary, PartnerCategory, PriceUnit, RatingCategory, RatingScores } from '@pgos/shared';
import { SITE } from '../site';

export interface ListingCardData {
  slug: string;
  name: string;
  city: string;
  locality: string;
  gender: GenderType;
  headline: string;
  food: FoodOption;
  photo: string | null;
  amenities: ListingAmenity[];
  nearby: string[];
  summary: ListingSummary;
  /** Checked in person by the platform team. */
  verified: boolean;
  /** From verified residents; null until a PG has three ratings. */
  rating: { average: number; count: number } | null;
}

export interface Review {
  id: string;
  overall: number;
  scores: RatingScores;
  comment: string;
  month: string;
  ownerReply: string | null;
}

export interface Ratings {
  count: number;
  average: number;
  categories: Record<RatingCategory, number | null>;
  reviews: Review[];
}

export interface ListingDetail extends Omit<ListingCardData, 'photo' | 'rating'> {
  ratings: Ratings | null;
  address: string;
  description: string;
  rules: string;
  photos: string[];
  mapUrl: string | null;
  contactPhone: string;
  whatsappUrl: string;
  updatedAt: string;
}

export class NotFound extends Error {}

async function get<T>(path: string): Promise<T> {
  // Vacancy changes as owners check tenants in and out, so pages refresh every minute.
  const res = await fetch(`${SITE.api}/v1/public${path}`, { next: { revalidate: 60 } });
  if (res.status === 404) throw new NotFound(path);
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return (await res.json()) as T;
}

export const getCities = () => get<{ city: string; listings: number }[]>('/cities');
export const searchListings = (params: URLSearchParams) => get<{ city: string; count: number; items: ListingCardData[] }>(`/listings?${params.toString()}`);
export const getListing = (slug: string) => get<ListingDetail>(`/listings/${encodeURIComponent(slug)}`);

export interface Partner {
  slug: string;
  businessName: string;
  contactName: string;
  category: PartnerCategory;
  city: string;
  locality: string;
  headline: string;
  description: string;
  priceFromPaise: number | null;
  priceUnit: PriceUnit;
  timings: string;
  offerings: string[];
  photos: string[];
  mapUrl: string | null;
  contactPhone: string;
  available: boolean;
  verified: boolean;
  updatedAt: string;
}

export const getPartnerCities = () => get<{ city: string; category: PartnerCategory; count: number }[]>('/partners/cities');
export const searchPartners = (params: URLSearchParams) =>
  get<{ city: string; category: PartnerCategory | null; count: number; items: Partner[] }>(`/partners?${params.toString()}`);
export const getPartner = (slug: string) => get<Partner & { whatsappUrl: string }>(`/partners/${encodeURIComponent(slug)}`);

/**
 * Listings across every city: the API searches one city at a time, so ask each city in parallel
 * (cached for a minute) and interleave them, keeping each city's own ranking.
 */
export async function searchAllCities(extra: Record<string, string> = {}): Promise<{ cities: { city: string; listings: number }[]; items: ListingCardData[] }> {
  const cities = await getCities().catch(() => [] as { city: string; listings: number }[]);
  const lists = await Promise.all(cities.map((c) => searchListings(new URLSearchParams({ city: c.city, ...extra })).then((r) => r.items).catch(() => [] as ListingCardData[])));
  const items: ListingCardData[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) items.push(l[i]!);
  return { cities, items };
}
