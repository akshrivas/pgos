/**
 * API error shape (FSD §8): { code, message, details }. Messages are
 * translated in the app from the code, not taken from the API.
 */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN_ROLE',
  'FORBIDDEN_PROPERTY',
  'NOT_FOUND',
  'DUPLICATE_REQUEST',
  'IDEMPOTENCY_KEY_REQUIRED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_LOCKED',
  'OTP_RATE_LIMITED',
  'REFRESH_INVALID',
  'ONBOARDING_REQUIRED',
  'ALREADY_ONBOARDED',
  'NO_MEMBERSHIP',
  'INVITE_EXISTS',
  'MEMBER_IS_OWNER',
  'PROPERTY_HAS_ACTIVE_STAYS',
  'ROOM_EXISTS',
  'BED_NOT_VACANT',
  'STAY_NOT_ACTIVE',
  'AMOUNT_INVALID',
  'ALREADY_REVERSED',
  'REASON_REQUIRED',
  'CONSENT_REQUIRED',
  'ID_INVALID',
  'TENANT_HAS_ACTIVE_STAY',
  'TENANT_EXISTS',
  'IDEMPOTENCY_KEY_REUSED',
  'DATE_INVALID',
  'ROOM_BILLING_MISMATCH',
  'CRON_UNAUTHORIZED',
  'MONTH_INVALID',
  'EXPENSE_NOT_PENDING',
  'TOKEN_INVALID',
  'NO_GUARDIAN_PHONE',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
}
