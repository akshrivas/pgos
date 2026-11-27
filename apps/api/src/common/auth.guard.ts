import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { can, type Action } from '@pgos/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from './api-error';
import { ALLOW_NO_ORG, IS_PUBLIC, REQUIRED_ACTION, type AccessTokenPayload, type AuthedRequest } from './auth.context';
import { toPaise } from './convert';

/**
 * Global guard: verifies the access JWT, then loads the membership for the
 * token's organisation on every request so a removed Manager loses access
 * immediately and role/property scope is never trusted from the token (FSD §8).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new ApiError('UNAUTHENTICATED', 'Missing bearer token');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(header.slice(7));
    } catch {
      throw new ApiError('UNAUTHENTICATED', 'Invalid or expired token');
    }

    // Revoked sessions (logout, Owner signs out a manager's devices, FR-1.5) stop working at once.
    const session = await this.prisma.authSession.findUnique({ where: { id: payload.sid }, select: { revokedAt: true, expiresAt: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new ApiError('UNAUTHENTICATED', 'Session ended');
    }

    const deviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : null;
    const auth: NonNullable<AuthedRequest['auth']> = {
      userId: payload.sub,
      sessionId: payload.sid,
      orgId: null,
      membershipId: null,
      role: null,
      propertyIds: [],
      expenseLimitPaise: null,
      deviceId,
    };

    if (payload.org) {
      const membership = await this.prisma.asSystem((tx) =>
        tx.membership.findUnique({ where: { orgId_userId: { orgId: payload.org!, userId: payload.sub } } }),
      );
      if (!membership) throw new ApiError('NO_MEMBERSHIP', 'You are no longer a member of this organisation');
      auth.orgId = membership.orgId;
      auth.membershipId = membership.id;
      auth.role = membership.role;
      auth.propertyIds = membership.role === 'OWNER' ? [] : membership.propertyIds;
      auth.expenseLimitPaise = toPaise(membership.expenseLimitPaise);
    }
    req.auth = auth;

    const allowNoOrg = this.reflector.getAllAndOverride<boolean>(ALLOW_NO_ORG, targets);
    if (!auth.orgId && !allowNoOrg) throw new ApiError('ONBOARDING_REQUIRED');

    const action = this.reflector.getAllAndOverride<Action | undefined>(REQUIRED_ACTION, targets);
    if (action && (!auth.role || !can(auth.role, action))) {
      throw new ApiError('FORBIDDEN_ROLE', `Your role cannot do ${action}`);
    }
    return true;
  }
}
