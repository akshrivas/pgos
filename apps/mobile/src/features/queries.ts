import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Invite, Member, Property, RoomGrid } from '../lib/types';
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
