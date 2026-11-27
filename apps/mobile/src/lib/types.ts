import type { BedOccupancy, BillingMode, GenderType, Language, OccupancySummary, PropertySettings, Role } from '@pgos/shared';

/** Response shapes of the API endpoints the app uses. */

export interface Membership {
  orgId: string;
  orgName: string;
  role: Role;
  propertyIds: string[];
}

export interface UserInfo {
  id: string;
  phone: string;
  name: string | null;
  language: Language;
}

export interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;
  user: UserInfo;
  currentOrgId: string | null;
  memberships: Membership[];
  needsOnboarding: boolean;
}

export interface Property {
  id: string;
  name: string;
  address: string;
  city: string;
  genderType: GenderType;
  upiId: string | null;
  upiName: string | null;
  receiptPrefix: string;
  status: 'ACTIVE' | 'INACTIVE';
  settings: PropertySettings;
}

export interface GridBed {
  id: string;
  label: string;
  bedRentPaise: number;
  status: 'ACTIVE' | 'BLOCKED';
  occupancy: BedOccupancy;
  stay: { id: string; tenantId: string; tenantName: string; expectedCheckoutDate: string | null } | null;
}

export interface GridRoom {
  id: string;
  number: string;
  floorLabel: string | null;
  buildingLabel: string | null;
  sharing: number;
  billingMode: BillingMode;
  roomRentPaise: number | null;
  amenities: string[];
  beds: GridBed[];
}

export interface RoomGrid {
  propertyId: string;
  rooms: GridRoom[];
  occupancy: OccupancySummary;
}

export interface Member {
  id: string;
  userId: string;
  name: string | null;
  phone: string;
  role: Role;
  propertyIds: string[];
  expenseLimitPaise: number | null;
  isYou: boolean;
}

export interface Invite {
  id: string;
  phone: string;
  role: Role;
  propertyIds: string[];
  expenseLimitPaise: number | null;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  whatsappUrl?: string;
}
