import type { LaundryChargeKind, LaundryPricedLine, LaundryStatus, LaundryUnit, LocalDate, PartnerCategory, UserPaymentMethod } from '@pgos/shared';

/** Laundry Manager (LD-x) API shapes. Every path is under /laundry/:partnerId. */
export const laundryPath = (pid: string, rest = '') => `/laundry/${pid}${rest}`;
export const laundryKey = (pid: string, ...rest: unknown[]) => ['laundry', pid, ...rest];

export interface LaundryServiceRow {
  id: string;
  name: string;
  unit: LaundryUnit;
  pricePaise: number;
  active: boolean;
}

export interface LaundryPlanRow {
  id: string;
  name: string;
  pricePaise: number;
  quotaGrams: number;
  active: boolean;
  customers?: number;
}

export interface LaundryHome {
  business: { id: string; name: string; category: PartnerCategory };
  date: LocalDate;
  received: number;
  ready: number;
  late: number;
  deliveredToday: number;
  customers: number;
  onPlan: number;
  dueCount: number;
  duePaise: number;
  collectedThisMonthPaise: number;
  upiId: string | null;
  activeServices: number;
}

export interface LaundryCustomerRow {
  id: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  plan: LaundryPlanRow | null;
  onPlan: boolean;
  planPricePaise: number | null;
  planStart: LocalDate | null;
  planEnd: LocalDate | null;
  balancePaise: number;
  quotaLeftGrams: number | null;
  quotaUsedGrams: number;
  periodEnd: LocalDate | null;
  openOrders: number;
}

export interface LaundryOrderRow {
  id: string;
  orderNo: string;
  status: LaundryStatus;
  customer: { id: string; name: string; phone: string; address: string };
  lines: LaundryPricedLine[];
  pieces: number;
  grams: number;
  coveredGrams: number;
  totalPaise: number;
  receivedOn: LocalDate;
  readyBy: LocalDate;
  readyAt: string | null;
  deliveredAt: string | null;
  late: boolean;
  cancelReason: string;
  note: string;
  whatsapp?: string | null;
}

export type LaundryEntry =
  | { type: 'CHARGE'; id: string; kind: LaundryChargeKind; date: LocalDate; amountPaise: number; periodStart: LocalDate | null; periodEnd: LocalDate | null; orderNo: string | null; note: string; reversal: boolean; reversed: boolean }
  | { type: 'PAYMENT'; id: string; method: UserPaymentMethod; date: LocalDate; amountPaise: number; receiptNo: string | null; note: string; reversal: boolean; reversed: boolean };

export interface LaundryCustomerDetail extends LaundryCustomerRow {
  orders: LaundryOrderRow[];
  entries: LaundryEntry[];
}

export interface LaundryDue {
  id: string;
  name: string;
  phone: string;
  planName: string;
  openOrders: number;
  balancePaise: number;
  whatsapp: string;
}

export interface LaundryCreated {
  id: string;
  orderNo: string;
  totalPaise: number;
  coveredGrams: number;
  whatsapp: string | null;
}
