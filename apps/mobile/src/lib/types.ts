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
  /** Platform admin (reviews listings and partners). */
  isPlatformAdmin: boolean;
  /** Service businesses (mess, tiffin…) registered with this phone. */
  partners: PartnerSummary[];
}

export interface PartnerSummary {
  id: string;
  businessName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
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

export type TenantStatus = 'ACTIVE' | 'NOTICE' | 'PAST' | 'NEW';

export interface TenantRow {
  id: string;
  name: string;
  phone: string;
  status: TenantStatus;
  stayId: string | null;
  propertyName: string | null;
  roomNumber: string | null;
  bedLabel: string | null;
  rentPaise: number | null;
  balancePaise: number | null;
  expectedCheckoutDate: string | null;
}

export interface Tenant {
  id: string;
  name: string;
  phone: string;
  altPhone: string | null;
  occupation: string | null;
  homeAddress: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  notes: string | null;
  idType: string | null;
  idMasked: string | null;
  hasIdDetails: boolean;
}

export interface Stay {
  id: string;
  status: 'ACTIVE' | 'NOTICE' | 'CLOSED';
  property: { id: string; name: string };
  checkInDate: string;
  noticeDate: string | null;
  expectedCheckoutDate: string | null;
  checkOutDate: string | null;
  depositAgreedPaise: number;
  rentPaise: number | null;
  room: { id: string; number: string; billingMode: 'BED' | 'ROOM' } | null;
  bed: { id: string; label: string } | null;
  allocations: { id: string; roomNumber: string; bedLabel: string | null; rentPaise: number; startDate: string; endDate: string | null }[];
}

export interface LedgerEntry {
  type: 'CHARGE' | 'PAYMENT';
  id: string;
  kind: string;
  date: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  amountPaise: number;
  note?: string | null;
  reversesId: string | null;
  status?: 'PAID' | 'PARTIAL' | 'DUE' | 'OVERDUE' | null;
  method?: string;
  receiptNo?: string | null;
}

export interface TenantProfile {
  tenant: Tenant;
  status: TenantStatus;
  currentStay:
    | (Stay & {
        balancePaise: number;
        duesPaise: number;
        creditPaise: number;
        overduePaise: number;
        depositHeldPaise: number;
        lastReminderAt: string | null;
        ledger: LedgerEntry[];
      })
    | null;
  history: Stay[];
}

export interface DueRow {
  stayId: string;
  stayStatus: 'ACTIVE' | 'NOTICE' | 'CLOSED';
  tenantId: string;
  tenantName: string;
  phone: string;
  /** The tenant has a parent's number: receipts and reminders can go to the parent. */
  hasGuardian: boolean;
  propertyId: string;
  propertyName: string;
  roomNumber: string | null;
  bedLabel: string | null;
  duesPaise: number;
  overduePaise: number;
  creditPaise: number;
  oldestDueDate: string | null;
  daysOverdue: number;
  lastReminderAt: string | null;
}

export interface PaymentRow {
  id: string;
  stayId: string;
  amountPaise: number;
  method: string;
  purpose: 'DUES' | 'DEPOSIT';
  reference: string | null;
  receivedAt: string;
  receivedOn: string;
  receiptNo: string | null;
  reversesPaymentId: string | null;
  tenantId: string;
  tenantName: string;
  receivedByName: string | null;
  reversed: boolean;
}

export interface PaymentCreated {
  payment: PaymentRow;
  receiptUrl: string;
  balancePaise: number;
  whatsapp: { text: string; url: string };
  /** Present when the tenant has a parent's number. */
  whatsappGuardian: { text: string; url: string } | null;
}

export interface DashboardToday {
  month: { start: string; end: string };
  money: { billedPaise: number; collectedPaise: number; pendingPaise: number; expensesPaise: number; profitPaise: number | null; depositsHeldPaise: number };
  actions: { dues: { count: number; amountPaise: number; dueToday: number }; checkoutsIn7Days: number; noticesGiven: number; expensesAwaitingApproval: number };
}

export interface ExpenseItem {
  id: string;
  propertyId: string;
  category: string;
  amountPaise: number;
  spentOn: string;
  method: string;
  note: string | null;
  status: 'APPROVED' | 'NEEDS_APPROVAL' | 'REJECTED';
  reversesExpenseId: string | null;
  createdByName: string | null;
  reversed: boolean;
}

export interface ExpenseList {
  month: string;
  totalPaise: number;
  byCategory: { category: string; amountPaise: number }[];
  pendingApproval: number;
  items: ExpenseItem[];
}

export interface Deduction {
  kind: 'DAMAGE' | 'SHORT_NOTICE' | 'OTHER';
  note: string;
  amountPaise: number;
}

export interface SettlementPreview {
  checkoutDate: string;
  noticeDate: string | null;
  expectedCheckoutDate: string | null;
  shortNoticeDays: number;
  depositHeldPaise: number;
  pendingDuesPaise: number;
  creditPaise: number;
  rentReversals: { chargeId: string; amountPaise: number; reason: 'NOT_STAYED' | 'UNUSED_DAYS' }[];
  deductions: Deduction[];
}

export interface MonthlyReport {
  month: string;
  properties: string[];
  billedPaise: number;
  collectedPaise: number;
  collectedByMethod: { method: string; amountPaise: number }[];
  outstandingPaise: number;
  expensesPaise: number | null;
  expensesByCategory: { category: string; amountPaise: number }[] | null;
  profitPaise: number | null;
  depositsHeldPaise: number;
  occupancy: { occupiedBeds: number; noticeBeds: number; activeBeds: number; vacantBeds: number; occupancyPct: number };
}

export interface ActivityRow {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actorName: string | null;
  createdAt: string;
  amountPaise: number | null;
}
