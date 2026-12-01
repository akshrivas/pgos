import { now, today as clockToday } from '../common/clock';
import { Injectable } from '@nestjs/common';
import { expenseNeedsApproval, monthRange, type ExpenseCreateInput, type ExpenseListQuery, type ReverseInput } from '@pgos/shared';
import type { Expense } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import { runIdempotent, type IdempotencyContext } from '../common/idempotency';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { PrismaService } from '../prisma/prisma.service';

export function serializeExpense(e: Expense) {
  return {
    id: e.id,
    propertyId: e.propertyId,
    category: e.category,
    amountPaise: toPaise(e.amountPaise),
    spentOn: toLocalDate(e.spentOn),
    method: e.method,
    note: e.note,
    status: e.status,
    createdBy: e.createdBy,
    approvedBy: e.approvedBy,
    reversesExpenseId: e.reversesExpenseId,
    reason: e.reason,
    createdAt: e.createdAt.toISOString(),
  };
}

/** FR-7.1–7.3 expenses with Manager limits and Owner approval. */
@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** FR-7.2: a Manager's expense above their limit is saved as "Needs approval". */
  async create(ctx: OrgContext, input: ExpenseCreateInput, idem: IdempotencyContext) {
    assertPropertyAccess(ctx, input.propertyId);
    return this.prisma.withOrg(ctx.orgId, (tx) =>
      runIdempotent(tx, ctx.orgId, idem, async () => {
        const status = expenseNeedsApproval(ctx.role, input.amountPaise, ctx.expenseLimitPaise) ? 'NEEDS_APPROVAL' : 'APPROVED';
        const e = await tx.expense.create({
          data: {
            orgId: ctx.orgId,
            propertyId: input.propertyId,
            category: input.category,
            amountPaise: fromPaise(input.amountPaise),
            spentOn: fromLocalDate(input.spentOn),
            method: input.method,
            note: input.note ?? null,
            status,
            approvedBy: status === 'APPROVED' ? ctx.userId : null,
            approvedAt: status === 'APPROVED' ? now() : null,
            clientUuid: idem.key,
            createdBy: ctx.userId,
          },
        });
        await this.audit.write(tx, ctx, { action: 'expense.create', entity: 'expenses', entityId: e.id, after: serializeExpense(e) });
        return serializeExpense(e);
      }),
    );
  }

  /** FR-7.3: expenses for a month with category totals; only approved ones are counted. */
  async list(ctx: OrgContext, q: ExpenseListQuery) {
    if (q.propertyId) assertPropertyAccess(ctx, q.propertyId);
    const { start, end } = monthRange(q.month);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const rows = await tx.expense.findMany({
        where: { propertyId: q.propertyId ?? propertyScope(ctx), spentOn: { gte: fromLocalDate(start), lte: fromLocalDate(end) } },
        orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }],
      });
      const reversed = new Set(rows.filter((r) => r.reversesExpenseId).map((r) => r.reversesExpenseId));
      const totals: Record<string, number> = {};
      let total = 0;
      for (const r of rows) {
        if (r.status !== 'APPROVED') continue;
        const a = toPaise(r.amountPaise);
        totals[r.category] = (totals[r.category] ?? 0) + a;
        total += a;
      }
      const userIds = [...new Set(rows.map((r) => r.createdBy))];
      const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
      const names = new Map(users.map((u) => [u.id, u.name]));
      return {
        month: q.month,
        totalPaise: total,
        byCategory: Object.entries(totals)
          .map(([category, amountPaise]) => ({ category, amountPaise }))
          .sort((a, b) => b.amountPaise - a.amountPaise),
        pendingApproval: rows.filter((r) => r.status === 'NEEDS_APPROVAL').length,
        items: rows.map((r) => ({ ...serializeExpense(r), createdByName: names.get(r.createdBy) ?? null, reversed: reversed.has(r.id) })),
      };
    });
  }

  /** FR-7.2 Owner approves; only then it counts. */
  async approve(ctx: OrgContext, id: string, approve: boolean) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.expense.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Expense not found');
      assertPropertyAccess(ctx, before.propertyId);
      if (before.status !== 'NEEDS_APPROVAL') throw new ApiError('EXPENSE_NOT_PENDING', 'This expense is not waiting for approval');
      const after = await tx.expense.update({
        where: { id },
        data: { status: approve ? 'APPROVED' : 'REJECTED', approvedBy: ctx.userId, approvedAt: now() },
      });
      await this.audit.write(tx, ctx, { action: approve ? 'expense.approve' : 'expense.reject', entity: 'expenses', entityId: id, before: serializeExpense(before), after: serializeExpense(after) });
      return serializeExpense(after);
    });
  }

  /** §6.6 reversal with a reason, Owner only. */
  async reverse(ctx: OrgContext, id: string, input: ReverseInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const original = await tx.expense.findUnique({ where: { id } });
      if (!original) throw new ApiError('NOT_FOUND', 'Expense not found');
      assertPropertyAccess(ctx, original.propertyId);
      if (original.reversesExpenseId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      const existing = await tx.expense.findFirst({ where: { reversesExpenseId: id } });
      if (existing) throw new ApiError('ALREADY_REVERSED', 'This expense is already reversed');
      const reversal = await tx.expense.create({
        data: {
          orgId: ctx.orgId,
          propertyId: original.propertyId,
          category: original.category,
          amountPaise: -original.amountPaise,
          spentOn: original.spentOn,
          method: original.method,
          status: original.status,
          note: original.note,
          reversesExpenseId: id,
          reason: input.reason,
          clientUuid: crypto.randomUUID(),
          createdBy: ctx.userId,
          approvedBy: ctx.userId,
          approvedAt: now(),
        },
      });
      await this.audit.write(tx, ctx, { action: 'expense.reverse', entity: 'expenses', entityId: id, before: serializeExpense(original), after: { reversalId: reversal.id, reason: input.reason } });
      return serializeExpense(reversal);
    });
  }
}
