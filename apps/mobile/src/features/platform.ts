import type { PartnerCategory, PriceUnit, ReviewStatus } from '@pgos/shared';

export interface PartnerFull {
  id: string;
  slug: string;
  phone: string;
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
  status: ReviewStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  newEnquiries?: number;
}

export interface AdminListing {
  id: string;
  slug: string;
  name: string;
  orgName: string;
  address: string;
  city: string;
  locality: string;
  headline: string;
  description: string;
  amenities: string[];
  photos: string[];
  contactPhone: string;
  reviewStatus: ReviewStatus;
  reviewNote: string | null;
  verified: boolean;
  updatedAt: string;
}

export const REVIEW_TONE = { PENDING: 'notice', APPROVED: 'occupied', REJECTED: 'blocked', SUSPENDED: 'blocked' } as const;
