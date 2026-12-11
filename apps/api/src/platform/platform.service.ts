import { Inject, Injectable } from '@nestjs/common';
import { normalizeIndianPhone } from '@pgos/shared';
import { Prisma } from '@prisma/client';
import { ApiError } from '../common/api-error';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService, type Tx } from '../prisma/prisma.service';

/**
 * Platform-level identity: who is a platform admin (from PLATFORM_ADMIN_PHONES) and the
 * platform audit log for admin and partner actions, which belong to no organisation.
 */
@Injectable()
export class PlatformService {
  private readonly admins: Set<string>;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.admins = new Set(
      config.PLATFORM_ADMIN_PHONES.split(',')
        .map((p) => normalizeIndianPhone(p.trim()))
        .filter((p): p is string => !!p),
    );
  }

  isAdminPhone(phone: string): boolean {
    return this.admins.has(phone);
  }

  async userPhone(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
    if (!user) throw new ApiError('UNAUTHENTICATED');
    return user.phone;
  }

  async assertAdmin(userId: string): Promise<void> {
    if (!this.isAdminPhone(await this.userPhone(userId))) throw new ApiError('FORBIDDEN_ROLE', 'Platform admins only');
  }

  async audit(tx: Tx, actorUserId: string, e: { action: string; entity: string; entityId: string; before?: unknown; after?: unknown }) {
    const json = (v: unknown) =>
      v === undefined || v === null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? Number(x) : x))) as Prisma.InputJsonValue);
    await tx.platformAudit.create({
      data: { actorUserId, action: e.action, entity: e.entity, entityId: e.entityId, before: json(e.before), after: json(e.after) },
    });
  }
}
