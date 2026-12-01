import { todayIST, type LocalDate } from '@pgos/shared';

/**
 * Business clock. In production it is the real time. Tests (NODE_ENV=test
 * only) can set PGOS_TEST_NOW to an ISO instant to simulate days and months
 * of a PG's life; auth, OTP and token expiry always use the real clock.
 */
export function now(): Date {
  const override = process.env.NODE_ENV === 'test' ? process.env.PGOS_TEST_NOW : undefined;
  return override ? new Date(override) : new Date();
}

/** Today's business date in IST. */
export function today(): LocalDate {
  return todayIST(now());
}
