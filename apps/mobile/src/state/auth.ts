import { create } from 'zustand';
import type { Language } from '@pgos/shared';
import { setLanguage } from '../i18n';
import { api, configureApi } from '../lib/api';
import { queryClient } from '../lib/query';
import { readRefreshToken, writeRefreshToken } from '../lib/secure';
import { storage } from '../lib/storage';
import type { Membership, PartnerSummary, SessionResponse, UserInfo } from '../lib/types';

/** partner / admin: platform users without a PG of their own (a PG owner who is an admin stays signedIn). */
type Status = 'booting' | 'signedOut' | 'onboarding' | 'signedIn' | 'partner' | 'admin';

interface AuthState {
  status: Status;
  accessToken: string | null;
  user: UserInfo | null;
  memberships: Membership[];
  currentOrgId: string | null;
  isPlatformAdmin: boolean;
  partners: PartnerSummary[];
  /** Phone typed on the login screen, carried to the OTP screen. */
  pendingPhone: string | null;
  /** Public demo only: the OTP returned by the API instead of an SMS. */
  demoCode: string | null;

  boot: () => Promise<void>;
  setPendingPhone: (phone: string | null, demoCode?: string | null) => void;
  applySession: (session: SessionResponse) => Promise<void>;
  completeOnboarding: (accessToken: string, orgId: string) => Promise<void>;
  setUser: (user: UserInfo) => void;
  /** A partner or admin who also runs a PG starts the PG setup. */
  startOnboarding: () => void;
  refresh: () => Promise<string | null>;
  logout: () => Promise<void>;
}

const LAST_ORG_KEY = 'pgos.lastOrgId';

function statusFor(session: Pick<SessionResponse, 'needsOnboarding' | 'currentOrgId' | 'isPlatformAdmin' | 'partners'>): Status {
  if (!session.needsOnboarding && session.currentOrgId) return 'signedIn';
  if (session.isPlatformAdmin) return 'admin';
  if (session.partners?.length) return 'partner';
  return 'onboarding';
}

let refreshing: Promise<string | null> | null = null;

export const useAuth = create<AuthState>((set, get) => ({
  status: 'booting',
  accessToken: null,
  user: null,
  memberships: [],
  currentOrgId: null,
  isPlatformAdmin: false,
  partners: [],
  pendingPhone: null,
  demoCode: null,

  /** On app start: exchange the stored refresh token for a session (FR-1.5: 30-day sessions). */
  boot: async () => {
    const token = await get().refresh();
    if (!token) set({ status: 'signedOut' });
  },

  setPendingPhone: (phone, demoCode = null) => set({ pendingPhone: phone, demoCode }),

  applySession: async (session) => {
    await writeRefreshToken(session.refreshToken);
    if (session.currentOrgId) storage.set(LAST_ORG_KEY, session.currentOrgId);
    // A brand-new user has no saved language yet: keep what they picked on the login screen.
    if (session.user.name) setLanguage(session.user.language);
    set({
      accessToken: session.accessToken,
      user: session.user,
      memberships: session.memberships,
      currentOrgId: session.currentOrgId,
      isPlatformAdmin: !!session.isPlatformAdmin,
      partners: session.partners ?? [],
      status: statusFor(session),
    });
  },

  completeOnboarding: async (accessToken, orgId) => {
    storage.set(LAST_ORG_KEY, orgId);
    set({ accessToken, currentOrgId: orgId });
    // Reload memberships and profile so the role is known.
    const me = await api<Pick<SessionResponse, 'user' | 'memberships' | 'needsOnboarding' | 'isPlatformAdmin' | 'partners'>>('/me');
    set({
      user: me.user,
      memberships: me.memberships,
      isPlatformAdmin: me.isPlatformAdmin,
      partners: me.partners,
      status: statusFor({ ...me, currentOrgId: orgId }),
    });
  },

  startOnboarding: () => set({ status: 'onboarding' }),

  setUser: (user) => {
    setLanguage(user.language);
    set({ user });
  },

  refresh: () => {
    // One refresh at a time; parallel 401s share it.
    refreshing ??= (async () => {
      try {
        const refreshToken = await readRefreshToken();
        if (!refreshToken) return null;
        const orgId = get().currentOrgId ?? storage.getString(LAST_ORG_KEY);
        const session = await api<SessionResponse>('/auth/refresh', {
          method: 'POST',
          auth: false,
          body: orgId ? { refreshToken, orgId } : { refreshToken },
        }).catch(async (e: unknown) => {
          // A stale org (member removed) should not lock the user out; retry without it.
          if (orgId && (e as { code?: string }).code === 'NO_MEMBERSHIP') {
            return api<SessionResponse>('/auth/refresh', { method: 'POST', auth: false, body: { refreshToken } });
          }
          throw e;
        });
        await get().applySession(session);
        return session.accessToken;
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === 'REFRESH_INVALID' || code === 'NO_MEMBERSHIP') {
          await writeRefreshToken(null);
          set({ status: 'signedOut', accessToken: null, user: null, memberships: [], currentOrgId: null, isPlatformAdmin: false, partners: [] });
        }
        return null;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  },

  logout: async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    await writeRefreshToken(null);
    storage.delete(LAST_ORG_KEY);
    queryClient.clear();
    set({ status: 'signedOut', accessToken: null, user: null, memberships: [], currentOrgId: null, isPlatformAdmin: false, partners: [] });
  },
}));

configureApi({
  getAccessToken: () => useAuth.getState().accessToken,
  refresh: () => useAuth.getState().refresh(),
});

/** The current membership (role and property scope). */
export function useMembership(): Membership | null {
  return useAuth((s) => s.memberships.find((m) => m.orgId === s.currentOrgId) ?? null);
}

export function useIsOwner(): boolean {
  return useMembership()?.role === 'OWNER';
}

export type { Language };
