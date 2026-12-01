import { now, today as clockToday } from '../common/clock';
import { Injectable } from '@nestjs/common';
import {
  addDays,
  deriveBedOccupancy,
  depositBalance,
  istStartOfDay,
  monthRange,
  shiftMonth,
  summarizeOccupancy,
  todayIST,
  type BedOccupancy,
  type MonthlyReportQuery,
} from '@pgos/shared';
import type { OrgContext } from '../common/auth.context';
import { fromLocalDate, toPaise } from '../common/convert';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { loadLedgers } from '../tenants/ledger';

/** FR-9.1–9.4 reports. Managers see collections and dues only (§2): no expenses or profit. */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async monthly(ctx: OrgContext, q: MonthlyReportQuery) {
    if (q.propertyId) assertPropertyAccess(ctx, q.propertyId);
    const scope = q.propertyId ?? propertyScope(ctx);
    const { start, end } = monthRange(q.month);
    const isOwner = ctx.role === 'OWNER';
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const properties = await tx.property.findMany({ where: { id: scope }, select: { id: true, name: true } });
      const [billed, payments, expenses, deposits, stays] = await Promise.all([
        tx.charge.groupBy({ by: ['kind'], where: { propertyId: scope, dueDate: { gte: fromLocalDate(start), lte: fromLocalDate(end) } }, _sum: { amountPaise: true } }),
        tx.payment.findMany({
          where: { propertyId: scope, purpose: 'DUES', method: { not: 'DEPOSIT_ADJUST' }, receivedAt: { gte: istStartOfDay(start), lt: istStartOfDay(addDays(end, 1)) } },
          select: { amountPaise: true, method: true, receivedBy: true },
        }),
        tx.expense.groupBy({ by: ['category'], where: { propertyId: scope, status: 'APPROVED', spentOn: { gte: fromLocalDate(start), lte: fromLocalDate(end) } }, _sum: { amountPaise: true } }),
        tx.depositEntry.findMany({ where: { stay: { propertyId: scope } }, select: { type: true, amountPaise: true } }),
        tx.stay.findMany({ where: { propertyId: scope, status: { in: ['ACTIVE', 'NOTICE', 'CLOSED'] } }, select: { id: true, status: true } }),
      ]);
      let outstanding = 0;
      const ledgers = await loadLedgers(tx, stays.map((s) => s.id));
      for (const s of stays) {
        const { state } = ledgers.get(s.id)!;
        outstanding += state.duesPaise;
      }
      const billedTotal = billed.reduce((s, b) => s + toPaise(b._sum.amountPaise ?? 0n), 0);
      const collected = payments.reduce((s, p) => s + toPaise(p.amountPaise), 0);
      const byMethod: Record<string, number> = {};
      for (const p of payments) byMethod[p.method] = (byMethod[p.method] ?? 0) + toPaise(p.amountPaise);
      const expenseRows = expenses.map((e) => ({ category: e.category, amountPaise: toPaise(e._sum.amountPaise ?? 0n) })).filter((e) => e.amountPaise !== 0).sort((a, b) => b.amountPaise - a.amountPaise);
      const expenseTotal = expenseRows.reduce((s, e) => s + e.amountPaise, 0);
      const occupancy = await this.occupancyNow(tx, scope);
      return {
        month: q.month,
        properties: properties.map((p) => p.name),
        billedPaise: billedTotal,
        billedByKind: billed.map((b) => ({ kind: b.kind, amountPaise: toPaise(b._sum.amountPaise ?? 0n) })).filter((b) => b.amountPaise !== 0),
        collectedPaise: collected,
        collectedByMethod: Object.entries(byMethod).map(([method, amountPaise]) => ({ method, amountPaise })),
        outstandingPaise: outstanding,
        expensesPaise: isOwner ? expenseTotal : null,
        expensesByCategory: isOwner ? expenseRows : null,
        profitPaise: isOwner ? collected - expenseTotal : null,
        depositsHeldPaise: depositBalance(deposits.map((d) => ({ type: d.type, amountPaise: toPaise(d.amountPaise) }))),
        occupancy,
      };
    });
  }

  /** FR-9.3 collections by date, method and collector. */
  async collections(ctx: OrgContext, q: MonthlyReportQuery) {
    if (q.propertyId) assertPropertyAccess(ctx, q.propertyId);
    const { start, end } = monthRange(q.month);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const rows = await tx.payment.findMany({
        where: { propertyId: q.propertyId ?? propertyScope(ctx), purpose: 'DUES', method: { not: 'DEPOSIT_ADJUST' }, receivedAt: { gte: istStartOfDay(start), lt: istStartOfDay(addDays(end, 1)) } },
        select: { amountPaise: true, method: true, receivedBy: true, receivedAt: true },
      });
      const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.receivedBy))] } }, select: { id: true, name: true } });
      const names = new Map(users.map((u) => [u.id, u.name ?? '']));
      const byCollector: Record<string, number> = {};
      for (const r of rows) byCollector[r.receivedBy] = (byCollector[r.receivedBy] ?? 0) + toPaise(r.amountPaise);
      return {
        month: q.month,
        totalPaise: rows.reduce((s, r) => s + toPaise(r.amountPaise), 0),
        byCollector: Object.entries(byCollector).map(([userId, amountPaise]) => ({ userId, name: names.get(userId) ?? '', amountPaise })),
      };
    });
  }

  /** FR-9.4 occupancy % by month (last 6 month-ends) and current vacant beds. */
  async occupancy(ctx: OrgContext, propertyId?: string) {
    if (propertyId) assertPropertyAccess(ctx, propertyId);
    const scope = propertyId ?? propertyScope(ctx);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const beds = await tx.bed.findMany({ where: { room: { propertyId: scope, status: 'ACTIVE' } }, select: { id: true, roomId: true, status: true } });
      const allocations = await tx.stayAllocation.findMany({ where: { room: { propertyId: scope } }, select: { roomId: true, bedId: true, startDate: true, endDate: true } });
      const today = clockToday();
      const months = [];
      for (let i = 5; i >= 0; i--) {
        const m = shiftMonth(today.slice(0, 7), -i);
        const at = i === 0 ? today : monthRange(m).end;
        const d = fromLocalDate(at);
        const occupied = beds.filter((b) => allocations.some((a) => (a.bedId === b.id || (a.bedId === null && a.roomId === b.roomId)) && a.startDate <= d && (!a.endDate || a.endDate >= d))).length;
        const active = beds.filter((b) => b.status === 'ACTIVE').length;
        months.push({ month: m, occupancyPct: active ? Math.round((occupied * 1000) / active) / 10 : 0 });
      }
      return { months, current: await this.occupancyNow(tx, scope) };
    });
  }

  private async occupancyNow(tx: Tx, scope: string | { in: string[] } | undefined) {
    const beds = await tx.bed.findMany({ where: { room: { propertyId: scope, status: 'ACTIVE' } }, select: { id: true, roomId: true, status: true } });
    const open = await tx.stayAllocation.findMany({ where: { room: { propertyId: scope }, endDate: null }, select: { roomId: true, bedId: true, stay: { select: { status: true } } } });
    const statuses: BedOccupancy[] = beds.map((b) => {
      const a = open.find((o) => o.bedId === b.id || (o.bedId === null && o.roomId === b.roomId));
      return deriveBedOccupancy(b.status, a ? a.stay.status : null);
    });
    return summarizeOccupancy(statuses);
  }
}
