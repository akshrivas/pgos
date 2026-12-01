import { now, today as clockToday } from '../common/clock';
import { Injectable } from '@nestjs/common';
import { depositBalance, istStartOfDay, monthBounds, todayIST, addDays } from '@pgos/shared';
import type { OrgContext } from '../common/auth.context';
import { fromLocalDate, toPaise } from '../common/convert';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { PrismaService } from '../prisma/prisma.service';
import { loadLedgers } from '../tenants/ledger';

/**
 * GET /dashboard/today (FR-8.1, 8.2): money this month and today's actions.
 * Deposits are always shown separately and never counted as income (FR-6.2).
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async today(ctx: OrgContext, propertyId?: string) {
    if (propertyId) assertPropertyAccess(ctx, propertyId);
    const today = clockToday();
    const { start, end } = monthBounds(today);
    const scope = propertyId ?? propertyScope(ctx);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const [billed, collected, expenses, stays, deposits] = await Promise.all([
        tx.charge.aggregate({ where: { propertyId: scope, dueDate: { gte: fromLocalDate(start), lte: fromLocalDate(end) } }, _sum: { amountPaise: true } }),
        tx.payment.aggregate({
          where: { propertyId: scope, purpose: 'DUES', method: { not: 'DEPOSIT_ADJUST' }, receivedAt: { gte: istStartOfDay(start), lt: istStartOfDay(addDays(end, 1)) } },
          _sum: { amountPaise: true },
        }),
        tx.expense.aggregate({
          where: { propertyId: scope, status: 'APPROVED', spentOn: { gte: fromLocalDate(start), lte: fromLocalDate(end) } },
          _sum: { amountPaise: true },
        }),
        tx.stay.findMany({
          where: { propertyId: scope, status: { in: ['ACTIVE', 'NOTICE'] } },
          select: { id: true, status: true, expectedCheckoutDate: true, noticeDate: true },
        }),
        tx.depositEntry.findMany({ where: { stay: { propertyId: scope } }, select: { type: true, amountPaise: true } }),
      ]);

      let pending = 0;
      let dueToday = 0;
      let overdueCount = 0;
      let overdueAmount = 0;
      const ledgers = await loadLedgers(tx, stays.map((s) => s.id), today);
      for (const s of stays) {
        const { state } = ledgers.get(s.id)!;
        pending += state.duesPaise;
        if (state.duesPaise > 0) {
          if (state.overduePaise > 0 || state.oldestDueDate === today) {
            overdueCount++;
            overdueAmount += state.duesPaise;
          }
          if (state.oldestDueDate === today) dueToday++;
        }
      }
      const weekAhead = addDays(today, 7);
      const checkoutsSoon = stays.filter((s) => s.expectedCheckoutDate && s.expectedCheckoutDate.toISOString().slice(0, 10) <= weekAhead).length;
      const collectedPaise = toPaise(collected._sum.amountPaise ?? 0n);
      const expensesPaise = toPaise(expenses._sum.amountPaise ?? 0n);
      const isOwner = ctx.role === 'OWNER';
      return {
        month: { start, end },
        money: {
          billedPaise: toPaise(billed._sum.amountPaise ?? 0n),
          collectedPaise,
          pendingPaise: pending,
          expensesPaise,
          // §2: Managers do not see profit.
          profitPaise: isOwner ? collectedPaise - expensesPaise : null,
          depositsHeldPaise: depositBalance(deposits.map((d) => ({ type: d.type, amountPaise: toPaise(d.amountPaise) }))),
        },
        actions: {
          dues: { count: overdueCount, amountPaise: overdueAmount, dueToday },
          checkoutsIn7Days: checkoutsSoon,
          noticesGiven: stays.filter((s) => s.status === 'NOTICE').length,
          expensesAwaitingApproval: await tx.expense.count({ where: { propertyId: scope, status: 'NEEDS_APPROVAL' } }),
        },
      };
    });
  }
}
