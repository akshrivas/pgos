import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from '@pgos/shared';
import { ApiError } from '../common/api-error';
import type { AccessTokenPayload } from '../common/auth.context';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { hmac, randomToken } from './crypto';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;
}

/** JWT 15-minute access + 30-day rotating refresh token per device (FSD §9, FR-1.5). */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private hashRefresh(token: string): string {
    return hmac(this.config.JWT_REFRESH_PEPPER, token);
  }

  private refreshExpiry(now: Date): Date {
    return new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  }

  signAccess(userId: string, sessionId: string, orgId: string | null): Promise<string> {
    const payload: AccessTokenPayload = { sub: userId, sid: sessionId, org: orgId };
    return this.jwt.signAsync(payload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });
  }

  async createSession(userId: string, orgId: string | null, deviceId: string | null, now = new Date()): Promise<TokenPair & { sessionId: string }> {
    const refreshToken = randomToken();
    const session = await this.prisma.authSession.create({
      data: { userId, tokenHash: this.hashRefresh(refreshToken), deviceId, expiresAt: this.refreshExpiry(now) },
    });
    return {
      sessionId: session.id,
      refreshToken,
      accessToken: await this.signAccess(userId, session.id, orgId),
      accessExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  /** Rotate: the presented refresh token stops working; the session slides another 30 days. */
  async rotate(refreshToken: string, now = new Date()): Promise<{ userId: string; sessionId: string; refreshToken: string }> {
    const session = await this.prisma.authSession.findUnique({ where: { tokenHash: this.hashRefresh(refreshToken) } });
    if (!session || session.revokedAt || session.expiresAt <= now) {
      throw new ApiError('REFRESH_INVALID', 'Session expired, please log in again');
    }
    const next = randomToken();
    await this.prisma.authSession.update({
      where: { id: session.id },
      data: { tokenHash: this.hashRefresh(next), expiresAt: this.refreshExpiry(now), lastUsedAt: now },
    });
    return { userId: session.userId, sessionId: session.id, refreshToken: next };
  }

  async revokeSession(sessionId: string, now = new Date()): Promise<void> {
    await this.prisma.authSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: now } });
  }

  /** Owner signs out a manager's devices (FR-1.5). */
  async revokeAllForUser(userId: string, now = new Date()): Promise<number> {
    const { count } = await this.prisma.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    return count;
  }

  async assertSessionActive(sessionId: string, now = new Date()): Promise<void> {
    const session = await this.prisma.authSession.findUnique({ where: { id: sessionId } });
    if (!session || session.revokedAt || session.expiresAt <= now) throw new ApiError('UNAUTHENTICATED', 'Session ended');
  }
}
