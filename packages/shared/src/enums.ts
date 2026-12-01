/**
 * Enumerations from FSD §4. Kept as const tuples so they can feed both
 * TypeScript unions and Zod enums. Names match the Prisma enums exactly.
 */

export const ROLES = ['OWNER', 'MANAGER'] as const;
export type Role = (typeof ROLES)[number];

export const LANGUAGES = ['en', 'hi'] as const;
export type Language = (typeof LANGUAGES)[number];

export const GENDER_TYPES = ['BOYS', 'GIRLS', 'COED'] as const;
export type GenderType = (typeof GENDER_TYPES)[number];

export const PROPERTY_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

export const BILLING_MODES = ['BED', 'ROOM'] as const;
export type BillingMode = (typeof BILLING_MODES)[number];

export const ROOM_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

/** Stored bed status. Occupancy is derived, see `BedOccupancy`. */
export const BED_STATUSES = ['ACTIVE', 'BLOCKED'] as const;
export type BedStatus = (typeof BED_STATUSES)[number];

/** Derived bed status shown in the room grid (FR-2.5). */
export const BED_OCCUPANCY = ['OCCUPIED', 'NOTICE', 'VACANT', 'BLOCKED'] as const;
export type BedOccupancy = (typeof BED_OCCUPANCY)[number];

export const ID_TYPES = ['AADHAAR', 'PAN', 'DRIVING_LICENCE', 'PASSPORT', 'OTHER'] as const;
export type IdType = (typeof ID_TYPES)[number];

export const STAY_STATUSES = ['ACTIVE', 'NOTICE', 'CLOSED'] as const;
export type StayStatus = (typeof STAY_STATUSES)[number];

export const CHARGE_KINDS = ['RENT', 'LATE_FEE', 'ELECTRICITY', 'EXTRA', 'DISCOUNT'] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];

/** Derived charge status (FSD §4 "Derived values"). */
export const CHARGE_STATUSES = ['PAID', 'PARTIAL', 'DUE', 'OVERDUE'] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];

export const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK', 'OTHER', 'DEPOSIT_ADJUST'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** Methods a user can pick when collecting money. DEPOSIT_ADJUST is internal (FSD §6.5). */
export const USER_PAYMENT_METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'] as const;
export type UserPaymentMethod = (typeof USER_PAYMENT_METHODS)[number];

export const PAYMENT_PURPOSES = ['DUES', 'DEPOSIT'] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

export const DEPOSIT_ENTRY_TYPES = ['COLLECTED', 'DEDUCTED', 'REFUNDED'] as const;
export type DepositEntryType = (typeof DEPOSIT_ENTRY_TYPES)[number];

export const EXPENSE_CATEGORIES = [
  'ELECTRICITY',
  'WATER',
  'FOOD',
  'STAFF_SALARY',
  'MAINTENANCE',
  'INTERNET',
  'HOUSEKEEPING',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_STATUSES = ['APPROVED', 'NEEDS_APPROVAL', 'REJECTED'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const MESSAGE_KINDS = ['RENT_REMINDER', 'RECEIPT', 'VACANCY_SHARE', 'SETTLEMENT', 'ABSENCE'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** Roll call (attendance): one mark per stay per day. */
export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LEAVE'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const MESSAGE_CHANNELS = ['WA_LINK'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

export const INVITE_STATUSES = ['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED'] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

/** RENT settles before ELECTRICITY, EXTRA and LATE_FEE on the same due date (FSD §6.2). */
export const CHARGE_KIND_PRIORITY: Record<ChargeKind, number> = {
  RENT: 0,
  ELECTRICITY: 1,
  EXTRA: 2,
  LATE_FEE: 3,
  DISCOUNT: 4,
};
