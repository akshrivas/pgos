import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorBody, ErrorCode } from '@pgos/shared';

const STATUS: Partial<Record<ErrorCode, HttpStatus>> = {
  VALIDATION_FAILED: HttpStatus.BAD_REQUEST,
  GOOGLE_TOKEN_INVALID: HttpStatus.UNAUTHORIZED,
  STUDENT_LOGIN_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  STUDENT_LINK_INVALID: HttpStatus.GONE,
  UPLOAD_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  UPLOAD_INVALID: HttpStatus.BAD_REQUEST,
  AMOUNT_INVALID: HttpStatus.BAD_REQUEST,
  REASON_REQUIRED: HttpStatus.BAD_REQUEST,
  CONSENT_REQUIRED: HttpStatus.BAD_REQUEST,
  IDEMPOTENCY_KEY_REQUIRED: HttpStatus.BAD_REQUEST,
  OTP_INVALID: HttpStatus.BAD_REQUEST,
  OTP_EXPIRED: HttpStatus.BAD_REQUEST,
  UNAUTHENTICATED: HttpStatus.UNAUTHORIZED,
  REFRESH_INVALID: HttpStatus.UNAUTHORIZED,
  FORBIDDEN_ROLE: HttpStatus.FORBIDDEN,
  FORBIDDEN_PROPERTY: HttpStatus.FORBIDDEN,
  NO_MEMBERSHIP: HttpStatus.FORBIDDEN,
  ONBOARDING_REQUIRED: HttpStatus.FORBIDDEN,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  OTP_LOCKED: HttpStatus.TOO_MANY_REQUESTS,
  OTP_RATE_LIMITED: HttpStatus.TOO_MANY_REQUESTS,
  TOO_MANY_REQUESTS: HttpStatus.TOO_MANY_REQUESTS,
  INTERNAL: HttpStatus.INTERNAL_SERVER_ERROR,
};

/** The single error shape { code, message, details } (FSD §8). Default status 409 for business-rule conflicts. */
export class ApiError extends HttpException {
  constructor(code: ErrorCode, message: string = code, details?: unknown, status?: HttpStatus) {
    const body: ApiErrorBody = details === undefined ? { code, message } : { code, message, details };
    super(body, status ?? STATUS[code] ?? HttpStatus.CONFLICT);
  }
}
