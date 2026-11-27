import { Injectable } from '@nestjs/common';
import { istStartOfDay, type AuditQuery } from '@pgos/shared';
import type { OrgContext } from '../common/auth.context';
import { PrismaService } from '../prisma/prisma.service';

/** FR-11.2 Activity screen: who did what, when; Managers see only their own actions (§2). */
@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ctx: OrgContext, q: AuditQuery) {
    const actor = ctx.role === 'OWNER' ? q.userId : ctx.userId;
    const rows = await this.prisma.withOrg(ctx.orgId, (tx) =>
      tx.auditLog.findMany({
        where: { actorUserId: actor, entity: q.entity, createdAt: q.from ? { gte: istStartOfDay(q.from) } : undefined },
        orderBy: { createdAt: 'desc' },
        take: q.limit,
      }),
    );
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])))] } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      actorUserId: r.actorUserId,
      actorName: r.actorUserId ? (names.get(r.actorUserId) ?? null) : null,
      createdAt: r.createdAt.toISOString(),
      // A small, safe summary for the list; full before/after stays in the database.
      amountPaise: MONEY_ENTITIES.has(r.entity) ? pickAmount(r.after) : null,
    }));
  }
}

const MONEY_ENTITIES = new Set(['payments', 'charges', 'expenses', 'stays']);

function pickAmount(after: unknown): number | null {
  if (after && typeof after === 'object') {
    const a = after as Record<string, unknown>;
    for (const k of ['amountPaise', 'rentPaise']) if (typeof a[k] === 'number') return a[k] as number;
  }
  return null;
}
