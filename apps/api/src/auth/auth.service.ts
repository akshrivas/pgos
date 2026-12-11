import { Injectable } from '@nestjs/common';
import type { Language, OtpVerifyInput, RefreshInput, Role } from '@pgos/shared';
import { ApiError } from '../common/api-error';
import { PlatformService } from '../platform/platform.service';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';

export interface MembershipSummary {
  orgId: string;
  orgName: string;
  role: Role;
  propertyIds: string[];
}

export interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;
  user: { id: string; phone: string; name: string | null; language: Language };
  /** The organisation this access token is for; null until onboarding. */
  currentOrgId: string | null;
  memberships: MembershipSummary[];
  /** FR-1.2: first login asks name and language, then creates the organisation. */
  needsOnboarding: boolean;
  /** Platform-level roles: admin (PLATFORM_ADMIN_PHONES) and the partner businesses on this phone. */
  isPlatformAdmin: boolean;
  partners: { id: string; businessName: string; status: string }[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly platform: PlatformService,
  ) {}

  private async platformRoles(phone: string) {
    const partners = await this.prisma.asSystem((tx) =>
      tx.partner.findMany({ where: { phone }, select: { id: true, businessName: true, status: true }, orderBy: { createdAt: 'asc' } }),
    );
    return { isPlatformAdmin: this.platform.isAdminPhone(phone), partners };
  }

  sendOtp(phone: string) {
    return this.otp.send(phone);
  }

  async verifyOtp(input: OtpVerifyInput): Promise<SessionResponse> {
    await this.otp.verify(input.phone, input.code);

    const now = new Date();
    const userId = await this.prisma.asSystem(async (tx) => {
      const user = await tx.user.upsert({ where: { phone: input.phone }, create: { phone: input.phone }, update: {} });
      await this.acceptPendingInvites(tx, user.id, input.phone, now);
      return user.id;
    });

    const memberships = await this.memberships(userId);
    const orgId = this.pickOrg(memberships, input.orgId);
    const pair = await this.tokens.createSession(userId, orgId, input.deviceId ?? null, now);
    return this.response(userId, orgId, memberships, pair);
  }

  async refresh(input: RefreshInput): Promise<SessionResponse> {
    const rotated = await this.tokens.rotate(input.refreshToken);
    const memberships = await this.memberships(rotated.userId);
    const orgId = this.pickOrg(memberships, input.orgId);
    const accessToken = await this.tokens.signAccess(rotated.userId, rotated.sessionId, orgId);
    return this.response(rotated.userId, orgId, memberships, {
      accessToken,
      refreshToken: rotated.refreshToken,
      accessExpiresIn: 15 * 60,
    });
  }

  logout(sessionId: string): Promise<void> {
    return this.tokens.revokeSession(sessionId);
  }

  /** Re-issue an access token for another organisation on the same session (multi-org users). */
  async switchOrg(userId: string, sessionId: string, orgId: string): Promise<{ accessToken: string; currentOrgId: string }> {
    const memberships = await this.memberships(userId);
    if (!memberships.some((m) => m.orgId === orgId)) throw new ApiError('NO_MEMBERSHIP');
    return { accessToken: await this.tokens.signAccess(userId, sessionId, orgId), currentOrgId: orgId };
  }

  async me(userId: string, currentOrgId: string | null) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const memberships = await this.memberships(userId);
    return {
      user: { id: user.id, phone: user.phone, name: user.name, language: user.language },
      currentOrgId,
      memberships,
      needsOnboarding: memberships.length === 0 || !user.name,
      ...(await this.platformRoles(user.phone)),
    };
  }

  /** FR-1.4: a Manager invited by phone joins the organisation on their first OTP login. */
  private async acceptPendingInvites(tx: Tx, userId: string, phone: string, now: Date): Promise<void> {
    const invites = await tx.invite.findMany({ where: { phone, status: 'PENDING' } });
    for (const invite of invites) {
      if (invite.expiresAt <= now) {
        await tx.invite.update({ where: { id: invite.id }, data: { status: 'EXPIRED' } });
        continue;
      }
      const existing = await tx.membership.findUnique({ where: { orgId_userId: { orgId: invite.orgId, userId } } });
      if (!existing) {
        await tx.membership.create({
          data: {
            orgId: invite.orgId,
            userId,
            role: invite.role,
            propertyIds: invite.propertyIds,
            expenseLimitPaise: invite.expenseLimitPaise,
          },
        });
      }
      await tx.invite.update({ where: { id: invite.id }, data: { status: 'ACCEPTED' } });
      await tx.auditLog.create({
        data: {
          orgId: invite.orgId,
          actorUserId: userId,
          action: 'invite.accept',
          entity: 'invites',
          entityId: invite.id,
          after: { role: invite.role, propertyIds: invite.propertyIds },
        },
      });
    }
  }

  private async memberships(userId: string): Promise<MembershipSummary[]> {
    const rows = await this.prisma.asSystem((tx) =>
      tx.membership.findMany({ where: { userId }, include: { org: true }, orderBy: { createdAt: 'asc' } }),
    );
    return rows.map((m) => ({ orgId: m.orgId, orgName: m.org.name, role: m.role, propertyIds: m.propertyIds }));
  }

  private pickOrg(memberships: MembershipSummary[], requested?: string): string | null {
    if (requested) {
      if (!memberships.some((m) => m.orgId === requested)) throw new ApiError('NO_MEMBERSHIP');
      return requested;
    }
    return memberships[0]?.orgId ?? null;
  }

  private async response(
    userId: string,
    orgId: string | null,
    memberships: MembershipSummary[],
    pair: { accessToken: string; refreshToken: string; accessExpiresIn: number },
  ): Promise<SessionResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      accessExpiresIn: pair.accessExpiresIn,
      user: { id: user.id, phone: user.phone, name: user.name, language: user.language },
      currentOrgId: orgId,
      memberships,
      needsOnboarding: memberships.length === 0 || !user.name,
      ...(await this.platformRoles(user.phone)),
    };
  }
}
