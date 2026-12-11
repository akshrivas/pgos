import type { FoodOption, GenderType, ListingAmenity, ListingSummary, PartnerCategory, PriceUnit } from '@pgos/shared';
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
}

export interface ListingDetail extends Omit<ListingCardData, 'photo'> {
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
