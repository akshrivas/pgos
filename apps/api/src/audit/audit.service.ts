import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../common/auth.context';
import type { Tx } from '../prisma/prisma.service';

export interface AuditEntry {
  action: string; // e.g. "payment.create", "invite.revoke"
  entity: string; // table name, e.g. "payments"
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

/** JSON-safe copy: BigInt → number, Date → ISO string. */
function toJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === undefined || value === null) return Prisma.JsonNull;
  return JSON.parse(
    JSON.stringify(value, (_k, v: unknown) => (typeof v === 'bigint' ? Number(v) : v)),
  ) as Prisma.InputJsonValue;
}

/**
 * Append-only audit log (FR-11.1–11.3). Always called with the same
 * transaction client as the change, so the row and the audit entry commit
 * together or not at all (FSD §9 Money accuracy).
 */
@Injectable()
export class AuditService {
  async write(tx: Tx, ctx: Pick<AuthContext, 'userId' | 'deviceId'> & { orgId: string }, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({
      data: {
        orgId: ctx.orgId,
        actorUserId: ctx.userId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: toJson(entry.before),
        after: toJson(entry.after),
        deviceId: ctx.deviceId,
      },
    });
  }
}
