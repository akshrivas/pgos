import type { LocalDate, Meal, MealCounts, MessPlanKind, PartnerCategory, UserPaymentMethod } from '@pgos/shared';

/** Mess Manager (MS-x) API shapes. Every path is under /mess/:partnerId. */
export const messPath = (pid: string, rest = '') => `/mess/${pid}${rest}`;
export const messKey = (pid: string, ...rest: unknown[]) => ['mess', pid, ...rest];

export interface MessPlan {
  id: string;
  name: string;
  kind: MessPlanKind;
  pricePaise: number;
  meals: Meal[];
  mealCount: number | null;
  active: boolean;
  members?: number;
}

export interface MessHome {
  business: { id: string; name: string; category: PartnerCategory };
  date: LocalDate;
  today: MealCounts;
  tomorrow: MealCounts;
  members: number;
  dueCount: number;
  duePaise: number;
  collectedThisMonthPaise: number;
  upiId: string | null;
  activePlans: number;
  mealsServed: Meal[];
}

export interface MessMemberRow {
  id: string;
  name: string;
  phone: string;
  guardianName: string;
  guardianPhone: string | null;
  address: string;
  note: string;
  plan: MessPlan;
  pricePaise: number;
  startDate: LocalDate;
  endDate: LocalDate | null;
  balancePaise: number;
  mealsLeft: number | null;
  leave: Meal[];
}

export type MessEntry =
  | { type: 'CHARGE'; id: string; kind: 'PLAN' | 'PACK' | 'EXTRA'; date: LocalDate; amountPaise: number; periodStart: LocalDate | null; periodEnd: LocalDate | null; meals: number; note: string; reversal: boolean; reversed: boolean }
  | { type: 'PAYMENT'; id: string; method: UserPaymentMethod; date: LocalDate; amountPaise: number; receiptNo: string | null; note: string; reversal: boolean; reversed: boolean };

export interface MessMemberDetail extends MessMemberRow {
  entries: MessEntry[];
}

export interface MessDay {
  date: LocalDate;
  meals: Meal[];
  counts: MealCounts;
  members: { id: string; name: string; address: string; planName: string; kind: MessPlanKind; meals: Meal[]; leave: Meal[]; eating: Meal[]; served: Meal[]; mealsLeft: number | null }[];
  menu: { meal: Meal; text: string }[];
  menuShare: string;
}

export interface MessDue {
  id: string;
  name: string;
  phone: string;
  planName: string;
  balancePaise: number;
  endDate: LocalDate | null;
  whatsapp: string;
  whatsappGuardian: string | null;
}

export interface MessPaid {
  id: string;
  receiptNo: string;
  balancePaise: number;
  whatsapp: string;
  whatsappGuardian: string | null;
}

/** Whole rupees typed by the owner → paise, or null. */
export function rupeesToPaise(text: string): number | null {
  const n = Number(text.replace(/[^\d]/g, ''));
  return text.replace(/[^\d]/g, '') && Number.isSafeInteger(n) && n > 0 ? n * 100 : null;
}
