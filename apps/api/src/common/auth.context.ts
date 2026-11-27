import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@pgos/shared';
import type { Action } from '@pgos/shared';
import type { Request } from 'express';
import { ApiError } from './api-error';

export interface AccessTokenPayload {
  sub: string; // user id
  sid: string; // auth session id
  org: string | null; // current organisation
}

/** What every authenticated handler gets. Role and properties are loaded fresh per request. */
export interface AuthContext {
  userId: string;
  sessionId: string;
  orgId: string | null;
  membershipId: string | null;
  role: Role | null;
  /** Assigned properties for Managers; empty for Owners (all). */
  propertyIds: string[];
  expenseLimitPaise: number | null;
  deviceId: string | null;
}

/** Context for handlers that need an organisation (most of them). */
export interface OrgContext extends AuthContext {
  orgId: string;
  membershipId: string;
  role: Role;
}

export type AuthedRequest = Request & { auth?: AuthContext };

export const IS_PUBLIC = 'pgos:isPublic';
export const ALLOW_NO_ORG = 'pgos:allowNoOrg';
export const REQUIRED_ACTION = 'pgos:requiredAction';

/** No token needed (OTP endpoints, public receipt). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Authenticated, but the user may not have an organisation yet (onboarding, /me). */
export const AllowNoOrg = () => SetMetadata(ALLOW_NO_ORG, true);
/** Role check against the FSD §2 matrix. */
export const Can = (action: Action) => SetMetadata(REQUIRED_ACTION, action);

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw new ApiError('UNAUTHENTICATED');
  return req.auth;
});

export const Org = createParamDecorator((_: unknown, ctx: ExecutionContext): OrgContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  const auth = req.auth;
  if (!auth) throw new ApiError('UNAUTHENTICATED');
  if (!auth.orgId || !auth.role || !auth.membershipId) throw new ApiError('ONBOARDING_REQUIRED');
  return auth as OrgContext;
});
