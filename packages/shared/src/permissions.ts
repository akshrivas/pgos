import type { Role } from './enums';

/**
 * Role matrix (FSD §2). The API enforces it; the app uses it to hide
 * actions. Property scoping (a Manager only sees assigned properties) is
 * checked separately with `canAccessProperty`.
 */
export const ACTIONS = [
  'dashboard.view',
  'reports.view', // collections and dues
  'reports.profit', // profit lines, expenses by category
  'property.manage', // create/edit property, rooms, beds
  'settings.manage', // rent and deposit settings, message templates
  'tenant.manage', // add/edit tenant, check-in, bed transfer, notice
  'checkout.prepare',
  'checkout.approve', // confirm settlement and refund
  'payment.record',
  'payment.reverse',
  'charge.add', // one-off charge
  'charge.discount', // waive late fee, add discount
  'charge.reverse',
  'expense.record', // up to the manager's limit
  'expense.approve',
  'expense.reverse',
  'team.manage', // invite or remove users, sign out devices
  'audit.viewAll', // managers see own actions only
  'tenant.viewFullId',
  'attendance.mark', // roll call
] as const;
export type Action = (typeof ACTIONS)[number];

const MANAGER_ALLOWED: ReadonlySet<Action> = new Set<Action>([
  'dashboard.view',
  'reports.view',
  'tenant.manage',
  'checkout.prepare',
  'payment.record',
  'charge.add',
  'expense.record',
  'attendance.mark',
]);

export function can(role: Role, action: Action): boolean {
  if (role === 'OWNER') return true;
  return MANAGER_ALLOWED.has(action);
}

export interface MembershipScope {
  role: Role;
  /** Empty for Owners (all properties). */
  propertyIds: readonly string[];
}

export function canAccessProperty(scope: MembershipScope, propertyId: string): boolean {
  return scope.role === 'OWNER' || scope.propertyIds.includes(propertyId);
}

/** ID numbers: Owner sees the full number, Manager sees only the last 4 digits (FR-3.2). */
export function maskIdNumber(last4: string | null | undefined): string {
  return last4 ? `XXXX XXXX ${last4}` : '';
}

/** Manager expense above their limit needs Owner approval (FR-7.2). Null limit = no limit set → always approval. */
export function expenseNeedsApproval(role: Role, amountPaise: number, limitPaise: number | null): boolean {
  if (role === 'OWNER') return false;
  if (limitPaise === null) return true;
  return amountPaise > limitPaise;
}
