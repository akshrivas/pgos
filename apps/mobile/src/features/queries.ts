import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { DashboardToday, DueRow, Invite, Member, PaymentRow, Property, RoomGrid, TenantProfile, TenantRow } from '../lib/types';
import { useAuth } from '../state/auth';
import { useUi } from '../state/ui';

/** Query keys include the organisation so switching orgs never shows another org's cache. */
export const keys = {
  properties: (orgId: string | null) => ['org', orgId, 'properties'] as const,
  grid: (orgId: string | null, propertyId: string) => ['org', orgId, 'grid', propertyId] as const,
  members: (orgId: string | null) => ['org', orgId, 'members'] as const,
  invites: (orgId: string | null) => ['org', orgId, 'invites'] as const,
};

export function useProperties() {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({ queryKey: keys.properties(orgId), queryFn: () => api<Property[]>('/properties'), enabled: !!orgId });
}

/** The selected property (FR-8.5), falling back to the first one the user can see. */
export function useSelectedProperty(allowAll: boolean): { property: Property | null; properties: Property[]; isAll: boolean } {
  const { data = [] } = useProperties();
  const selectedId = useUi((s) => s.propertyId);
  const active = data.filter((p) => p.status === 'ACTIVE');
  if (allowAll && selectedId === null && active.length > 1) return { property: null, properties: active, isAll: true };
  const property = active.find((p) => p.id === selectedId) ?? active[0] ?? null;
  return { property, properties: active, isAll: false };
}

export function useRoomGrid(propertyId: string | null | undefined) {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({
    queryKey: keys.grid(orgId, propertyId ?? ''),
    queryFn: () => api<RoomGrid>(`/properties/${propertyId}/rooms`),
    enabled: !!orgId && !!propertyId,
  });
}

export function useMembers(enabled: boolean) {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({ queryKey: keys.members(orgId), queryFn: () => api<Member[]>('/org/members'), enabled: enabled && !!orgId });
}

export function useInvites(enabled: boolean) {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({ queryKey: keys.invites(orgId), queryFn: () => api<Invite[]>('/org/invites'), enabled: enabled && !!orgId });
}

export const tenantKeys = {
  all: (orgId: string | null) => ['org', orgId, 'tenants'] as const,
  list: (orgId: string | null, q: string, status: string) => ['org', orgId, 'tenants', 'list', q, status] as const,
  one: (orgId: string | null, id: string) => ['org', orgId, 'tenants', 'one', id] as const,
};

export function useTenants(q: string, status: string) {
  const orgId = useAuth((s) => s.currentOrgId);
  const params = new URLSearchParams({ status });
  if (q.trim()) params.set('q', q.trim());
  return useQuery({
    queryKey: tenantKeys.list(orgId, q.trim(), status),
    queryFn: () => api<TenantRow[]>(`/tenants?${params.toString()}`),
    enabled: !!orgId,
    placeholderData: (prev) => prev,
  });
}

export function useTenant(id: string | undefined) {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({
    queryKey: tenantKeys.one(orgId, id ?? ''),
    queryFn: () => api<TenantProfile>(`/tenants/${id}`),
    enabled: !!orgId && !!id,
  });
}

export function useDues(propertyId?: string | null) {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({
    queryKey: ['org', orgId, 'dues', propertyId ?? 'all'],
    queryFn: () => api<DueRow[]>(`/dues${propertyId ? `?propertyId=${propertyId}` : ''}`),
    enabled: !!orgId,
  });
}

export function usePayments(from: string, to: string, propertyId?: string | null) {
  const orgId = useAuth((s) => s.currentOrgId);
  const params = new URLSearchParams({ from, to });
  if (propertyId) params.set('propertyId', propertyId);
  return useQuery({
    queryKey: ['org', orgId, 'payments', from, to, propertyId ?? 'all'],
    queryFn: () => api<PaymentRow[]>(`/payments?${params.toString()}`),
    enabled: !!orgId,
  });
}

export function useDashboard(propertyId?: string | null) {
  const orgId = useAuth((s) => s.currentOrgId);
  return useQuery({
    queryKey: ['org', orgId, 'dashboard', propertyId ?? 'all'],
    queryFn: () => api<DashboardToday>(`/dashboard/today${propertyId ? `?propertyId=${propertyId}` : ''}`),
    enabled: !!orgId,
  });
}
