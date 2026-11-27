import { canAccessProperty } from '@pgos/shared';
import { ApiError } from './api-error';
import type { OrgContext } from './auth.context';

/** Property access is checked on every call (FSD §8). */
export function assertPropertyAccess(ctx: OrgContext, propertyId: string): void {
  if (!canAccessProperty(ctx, propertyId)) {
    throw new ApiError('FORBIDDEN_PROPERTY', 'You do not have access to this property');
  }
}

/** Prisma filter for property-scoped lists: Owners see all, Managers only their properties. */
export function propertyScope(ctx: OrgContext): { in: string[] } | undefined {
  return ctx.role === 'OWNER' ? undefined : { in: ctx.propertyIds };
}
