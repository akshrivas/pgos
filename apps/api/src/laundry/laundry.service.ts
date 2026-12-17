import { Injectable, Logger } from '@nestjs/common';
import {
  formatDisplayDate,
  hasLaundryManager,
  laundryIsLate,
  laundryOrderNo,
  laundryQuotaLeft,
  laundryReadyText,
  laundrySlipText,
  messBalance,
  messPeriodsToBill,
  messReceiptNo,
  messReceiptPrefix,
  messReceiptText,
  messReminderText,
  monthBounds,
  priceLaundryOrder,
  waMeUrl,
  type Language,
  type LaundryCustomerCreateInput,
  type LaundryCustomerInput,
  type LaundryOrderInput,
  type LaundryPaymentInput,
  type LaundryPlanChangeInput,
  type LaundryPlanInput,
  type LaundryPricedLine,
  type LaundryServiceInput,
  type LaundryStatus,
  type LocalDate,
} from '@pgos/shared';
import { Prisma, type LaundryCustomer, type LaundryOrder, type LaundryPlan, type Partner } from '@prisma/client';
import { ApiError } from '../common/api-error';
import { today as clockToday } from '../common/clock';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import type { IdempotencyContext } from '../common/idempotency';
import { PlatformService } from '../platform/platform.service';
import { PrismaService, type Tx } from '../prisma/prisma.service';

type CustomerWithPlan = LaundryCustomer & { plan: LaundryPlan | null };
type OrderWithCustomer = LaundryOrder & { customer: LaundryCustomer };

const serializePlan = (p: LaundryPlan) => ({ id: p.id, name: p.name, pricePaise: toPaise(p.pricePaise), quotaGrams: p.quotaGrams, active: p.active });

function serializeOrder(o: OrderWithCustomer, today: LocalDate) {
  const readyBy = toLocalDate(o.readyBy);
  return {
    id: o.id,
    orderNo: laundryOrderNo(o.orderNo),
    status: o.status,
    customer: { id: o.customer.id, name: o.customer.name, phone: o.customer.phone, address: o.customer.address },
    lines: o.lines as unknown as LaundryPricedLine[],
    pieces: o.pieces,
    grams: o.grams,
    coveredGrams: o.coveredGrams,
    totalPaise: toPaise(o.totalPaise),
    receivedOn: toLocalDate(o.receivedOn),
    readyBy,
    readyAt: o.readyAt?.toISOString() ?? null,
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
    late: laundryIsLate({ status: o.status, readyBy }, today),
    cancelReason: o.cancelReason,
    note: o.note,
  };
}

/**
 * Laundry Manager (LD-x) for LAUNDRY partners. Every call checks that the login phone owns the
 * partner, then runs inside `withPartner` so RLS only shows that partner's rows.
 */
@Injectable()
export class LaundryService {
  private readonly logger = new Logger('Laundry');

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformService,
  ) {}

  private async run<T>(userId: string, partnerId: string, fn: (tx: Tx, p: Partner) => Promise<T>): Promise<T> {
    const phone = await this.platform.userPhone(userId);
    const p = await this.prisma.asSystem((tx) => tx.partner.findUnique({ where: { id: partnerId } }));
    if (!p || p.phone !== phone) throw new ApiError('NOT_FOUND', 'Business not found');
    if (!hasLaundryManager(p.category)) throw new ApiError('VALIDATION_FAILED', 'Laundry Manager is for laundry businesses');
    return this.prisma.withPartner(partnerId, (tx) => fn(tx, p), { timeout: 20_000 });
  }

  private async idempotent<T>(tx: Tx, partnerId: string, idem: IdempotencyContext, fn: () => Promise<T>): Promise<T> {
    const inserted = await tx.$queryRaw<{ key: string }[]>`
      INSERT INTO laundry_idempotency_keys (partner_id, key, path, request_hash, response_body)
      VALUES (${partnerId}::uuid, ${idem.key}::uuid, ${idem.path}, ${idem.requestHash}, '{}'::jsonb)
      ON CONFLICT (partner_id, key) DO NOTHING RETURNING key`;
    if (inserted.length === 0) {
      const existing = await tx.laundryIdempotencyKey.findUniqueOrThrow({ where: { partnerId_key: { partnerId, key: idem.key } } });
      if (existing.requestHash !== idem.requestHash || existing.path !== idem.path) throw new ApiError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different request');
      return existing.responseBody as T;
    }
    const result = await fn();
    await tx.laundryIdempotencyKey.update({
      where: { partnerId_key: { partnerId, key: idem.key } },
      data: { responseBody: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue },
    });
    return result;
  }

  // ── Loading ─────────────────────────────────────────────────────────

  /** Balance, this month's plan quota and open orders for a set of customers, in five queries. */
  private async ledgers(tx: Tx, customers: CustomerWithPlan[], today: LocalDate) {
    const ids = customers.map((c) => c.id);
    const [charges, payments, open] = await Promise.all([
      tx.laundryCharge.findMany({ where: { customerId: { in: ids } }, select: { id: true, customerId: true, kind: true, amountPaise: true, periodStart: true, periodEnd: true, reversesChargeId: true } }),
      tx.laundryPayment.findMany({ where: { customerId: { in: ids } }, select: { customerId: true, amountPaise: true } }),
      tx.laundryOrder.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, status: { in: ['RECEIVED', 'READY'] } }, _count: { _all: true } }),
    ]);
    const reversed = new Set(charges.map((c) => c.reversesChargeId).filter(Boolean));
    const period = new Map<string, { start: LocalDate; end: LocalDate }>();
    for (const c of charges) {
      if (c.kind !== 'PLAN' || c.reversesChargeId || reversed.has(c.id) || !c.periodStart || !c.periodEnd) continue;
      const start = toLocalDate(c.periodStart), end = toLocalDate(c.periodEnd);
      if (start <= today && today <= end) period.set(c.customerId, { start, end });
    }
    const starts = [...period.values()].map((p) => p.start).sort();
    const used = starts.length
      ? await tx.laundryOrder.findMany({
          where: { customerId: { in: [...period.keys()] }, status: { not: 'CANCELLED' }, coveredGrams: { gt: 0 }, receivedOn: { gte: fromLocalDate(starts[0]!) } },
          select: { customerId: true, coveredGrams: true, receivedOn: true },
        })
      : [];
    const out = new Map<string, { balancePaise: number; period: { start: LocalDate; end: LocalDate } | null; usedGrams: number; openOrders: number }>();
    for (const c of customers) {
      const p = period.get(c.id) ?? null;
      out.set(c.id, {
        balancePaise: messBalance(
          charges.filter((x) => x.customerId === c.id).map((x) => ({ amountPaise: toPaise(x.amountPaise) })),
          payments.filter((x) => x.customerId === c.id).map((x) => ({ amountPaise: toPaise(x.amountPaise) })),
        ),
        period: p,
        usedGrams: p ? used.filter((u) => u.customerId === c.id && toLocalDate(u.receivedOn) >= p.start && toLocalDate(u.receivedOn) <= p.end).reduce((a, u) => a + u.coveredGrams, 0) : 0,
        openOrders: open.find((o) => o.customerId === c.id)?._count._all ?? 0,
      });
    }
    return out;
  }

  private customerRow(c: CustomerWithPlan, l: { balancePaise: number; period: { start: LocalDate; end: LocalDate } | null; usedGrams: number; openOrders: number }, today: LocalDate) {
    const planEnd = toLocalDate(c.planEnd);
    const onPlan = !!c.plan && (!planEnd || planEnd >= today);
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      address: c.address,
      note: c.note,
      plan: c.plan ? serializePlan(c.plan) : null,
      onPlan,
      planPricePaise: c.planPricePaise === null ? null : toPaise(c.planPricePaise),
      planStart: toLocalDate(c.planStart),
      planEnd,
      balancePaise: l.balancePaise,
      /** Null when no plan month covers today. */
      quotaLeftGrams: c.plan && l.period ? laundryQuotaLeft(c.plan.quotaGrams, l.usedGrams) : null,
      quotaUsedGrams: l.usedGrams,
      periodEnd: l.period?.end ?? null,
      openOrders: l.openOrders,
    };
  }

  private async rows(tx: Tx, today: LocalDate, where: Prisma.LaundryCustomerWhereInput = {}) {
    const customers = await tx.laundryCustomer.findMany({ where, include: { plan: true }, orderBy: { name: 'asc' } });
    const l = await this.ledgers(tx, customers, today);
    return customers.map((c) => this.customerRow(c, l.get(c.id)!, today));
  }

  private async customer(tx: Tx, id: string): Promise<CustomerWithPlan> {
    const c = await tx.laundryCustomer.findUnique({ where: { id }, include: { plan: true } });
    if (!c) throw new ApiError('NOT_FOUND', 'Customer not found');
    return c;
  }

  // ── Home ────────────────────────────────────────────────────────────

  async home(userId: string, partnerId: string) {
    return this.run(userId, partnerId, async (tx, p) => {
      const date = clockToday();
      await this.billPartner(tx, partnerId, date);
      const [received, ready, late, deliveredToday, rows, settings, services] = await Promise.all([
        tx.laundryOrder.count({ where: { status: 'RECEIVED' } }),
        tx.laundryOrder.count({ where: { status: 'READY' } }),
        tx.laundryOrder.count({ where: { status: 'RECEIVED', readyBy: { lt: fromLocalDate(date) } } }),
        tx.laundryOrder.count({ where: { status: 'DELIVERED', deliveredAt: { gte: new Date(`${date}T00:00:00+05:30`) } } }),
        this.rows(tx, date),
        tx.laundrySettings.findUnique({ where: { partnerId } }),
        tx.laundryService.count({ where: { active: true } }),
      ]);
      const { start, end } = monthBounds(date);
      const collected = await tx.laundryPayment.aggregate({ where: { paidOn: { gte: fromLocalDate(start), lte: fromLocalDate(end) } }, _sum: { amountPaise: true } });
      const dues = rows.filter((r) => r.balancePaise > 0);
      return {
        business: { id: p.id, name: p.businessName, category: p.category },
        date,
        received,
        ready,
        late,
        deliveredToday,
        customers: rows.length,
        onPlan: rows.filter((r) => r.onPlan).length,
        dueCount: dues.length,
        duePaise: dues.reduce((a, r) => a + r.balancePaise, 0),
        collectedThisMonthPaise: toPaise(collected._sum.amountPaise ?? 0n),
        upiId: settings?.upiId ?? null,
        activeServices: services,
      };
    });
  }

  async settings(userId: string, partnerId: string, upiId: string | null) {
    return this.run(userId, partnerId, async (tx) => {
      await tx.laundrySettings.upsert({ where: { partnerId }, create: { partnerId, upiId }, update: { upiId } });
      return { ok: true };
    });
  }

  // ── Price list and plans (LD-1) ─────────────────────────────────────

  async services(userId: string, partnerId: string) {
    return this.run(userId, partnerId, async (tx) => {
      const s = await tx.laundryService.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'asc' }] });
      return s.map((x) => ({ id: x.id, name: x.name, unit: x.unit, pricePaise: toPaise(x.pricePaise), active: x.active }));
    });
  }

  async saveService(userId: string, partnerId: string, input: LaundryServiceInput, id?: string) {
    return this.run(userId, partnerId, async (tx) => {
      const data = { name: input.name, unit: input.unit, pricePaise: fromPaise(input.pricePaise), active: input.active };
      if (!id) return { id: (await tx.laundryService.create({ data: { partnerId, ...data } })).id };
      if (!(await tx.laundryService.findUnique({ where: { id } }))) throw new ApiError('NOT_FOUND', 'Service not found');
      await tx.laundryService.update({ where: { id }, data });
      return { id };
    });
  }

  async plans(userId: string, partnerId: string) {
    return this.run(userId, partnerId, async (tx) => {
      const date = fromLocalDate(clockToday());
      const plans = await tx.laundryPlan.findMany({
        orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
        include: { _count: { select: { customers: { where: { OR: [{ planEnd: null }, { planEnd: { gte: date } }] } } } } },
      });
      return plans.map((p) => ({ ...serializePlan(p), customers: p._count.customers }));
    });
  }

  async savePlan(userId: string, partnerId: string, input: LaundryPlanInput, id?: string) {
    return this.run(userId, partnerId, async (tx) => {
      const data = { name: input.name, pricePaise: fromPaise(input.pricePaise), quotaGrams: input.quotaGrams, active: input.active };
      if (!id) return serializePlan(await tx.laundryPlan.create({ data: { partnerId, ...data } }));
      if (!(await tx.laundryPlan.findUnique({ where: { id } }))) throw new ApiError('NOT_FOUND', 'Plan not found');
      return serializePlan(await tx.laundryPlan.update({ where: { id }, data }));
    });
  }

  // ── Customers ───────────────────────────────────────────────────────

  async customers(userId: string, partnerId: string) {
    return this.run(userId, partnerId, async (tx) => {
      const date = clockToday();
      await this.billPartner(tx, partnerId, date);
      return this.rows(tx, date);
    });
  }

  async customerDetail(userId: string, partnerId: string, id: string) {
    return this.run(userId, partnerId, (tx) => this.detailIn(tx, id));
  }

  private async detailIn(tx: Tx, id: string) {
    const date = clockToday();
    const c = await this.customer(tx, id);
    await this.billCustomer(tx, c, date);
    const row = this.customerRow(c, (await this.ledgers(tx, [c], date)).get(id)!, date);
    const [charges, payments, orders] = await Promise.all([
      tx.laundryCharge.findMany({ where: { customerId: id }, orderBy: { createdAt: 'desc' } }),
      tx.laundryPayment.findMany({ where: { customerId: id }, orderBy: { createdAt: 'desc' } }),
      tx.laundryOrder.findMany({ where: { customerId: id }, include: { customer: true }, orderBy: { orderNo: 'desc' }, take: 20 }),
    ]);
    const orderNos = new Map(orders.map((o) => [o.id, laundryOrderNo(o.orderNo)]));
    const reversedC = new Set(charges.map((c) => c.reversesChargeId).filter(Boolean));
    const reversedP = new Set(payments.map((p) => p.reversesPaymentId).filter(Boolean));
    const entries = [
      ...charges.map((c) => ({
        type: 'CHARGE' as const,
        id: c.id,
        kind: c.kind,
        date: toLocalDate(c.dueDate),
        amountPaise: toPaise(c.amountPaise),
        periodStart: toLocalDate(c.periodStart),
        periodEnd: toLocalDate(c.periodEnd),
        orderNo: c.orderId ? (orderNos.get(c.orderId) ?? null) : null,
        note: c.note,
        reversal: !!c.reversesChargeId,
        reversed: reversedC.has(c.id),
        at: c.createdAt.toISOString(),
      })),
      ...payments.map((p) => ({ type: 'PAYMENT' as const, id: p.id, method: p.method, date: toLocalDate(p.paidOn), amountPaise: toPaise(p.amountPaise), receiptNo: p.receiptNo, note: p.note, reversal: !!p.reversesPaymentId, reversed: reversedP.has(p.id), at: p.createdAt.toISOString() })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return { ...row, orders: orders.map((o) => serializeOrder(o, date)), entries };
  }

  /** Owner check for a student connect link: the customer, and the business it belongs to. */
  async customerForLink(userId: string, partnerId: string, id: string) {
    return this.run(userId, partnerId, async (tx, p) => {
      const c = await this.customer(tx, id);
      return { partner: { id: p.id, businessName: p.businessName }, customer: { id: c.id, name: c.name, phone: c.phone } };
    });
  }

  /**
   * The student portal's view of one customer (read-only apart from the lazy plan billing every read
   * does). The caller has already checked the student is linked to this customer.
   */
  async studentView(partnerId: string, customerId: string) {
    const p = await this.prisma.asSystem((tx) => tx.partner.findUnique({ where: { id: partnerId } }));
    if (!p) throw new ApiError('NOT_FOUND', 'Business not found');
    return this.prisma.withPartner(partnerId, async (tx) => {
      const d = await this.detailIn(tx, customerId);
      const settings = await tx.laundrySettings.findUnique({ where: { partnerId } });
      return {
        business: { name: p.businessName, slug: p.slug, phone: p.contactPhone, category: p.category, upiId: settings?.upiId ?? null },
        customer: {
          plan: d.plan && d.onPlan ? { name: d.plan.name, quotaGrams: d.plan.quotaGrams } : null,
          quotaLeftGrams: d.quotaLeftGrams,
          periodEnd: d.periodEnd,
          balancePaise: d.balancePaise,
        },
        orders: d.orders.filter((o) => o.status !== 'CANCELLED').slice(0, 10).map((o) => ({ orderNo: o.orderNo, status: o.status, pieces: o.pieces, grams: o.grams, totalPaise: o.totalPaise, receivedOn: o.receivedOn, readyBy: o.readyBy, late: o.late })),
        payments: d.entries.filter((e) => e.type === 'PAYMENT' && !e.reversal && !e.reversed).slice(0, 12).map((e) => ({ date: e.date, amountPaise: e.amountPaise, method: (e as { method: string }).method, receiptNo: (e as { receiptNo: string | null }).receiptNo })),
      };
    }, { timeout: 20_000 });
  }

  async createCustomer(userId: string, partnerId: string, input: LaundryCustomerCreateInput, idem: IdempotencyContext) {
    return this.run(userId, partnerId, (tx) =>
      this.idempotent(tx, partnerId, idem, async () => {
        const date = clockToday();
        const plan = input.planId ? await tx.laundryPlan.findUnique({ where: { id: input.planId } }) : null;
        if (input.planId && (!plan || !plan.active)) throw new ApiError('VALIDATION_FAILED', 'Pick an active plan');
        const c = await tx.laundryCustomer.create({
          data: {
            partnerId,
            name: input.name,
            phone: input.phone,
            address: input.address,
            note: input.note,
            ...(plan ? { planId: plan.id, planPricePaise: input.pricePaise === null ? plan.pricePaise : fromPaise(input.pricePaise), planStart: fromLocalDate(date) } : {}),
          },
          include: { plan: true },
        });
        await this.billCustomer(tx, c, date);
        return { id: c.id };
      }),
    );
  }

  async updateCustomer(userId: string, partnerId: string, id: string, input: LaundryCustomerInput) {
    return this.run(userId, partnerId, async (tx) => {
      await this.customer(tx, id);
      await tx.laundryCustomer.update({ where: { id }, data: input });
      return { ok: true };
    });
  }

  /**
   * Start, change or stop a plan. Starting bills this month now; a change applies from the next
   * bill; stopping ends it today (the month already billed keeps its quota).
   */
  async changePlan(userId: string, partnerId: string, id: string, input: LaundryPlanChangeInput) {
    return this.run(userId, partnerId, async (tx) => {
      const date = clockToday();
      const c = await this.customer(tx, id);
      const onPlan = !!c.planId && (!c.planEnd || toLocalDate(c.planEnd)! >= date);
      if (!input.planId) {
        if (onPlan) await tx.laundryCustomer.update({ where: { id }, data: { planEnd: fromLocalDate(date) } });
        return { ok: true };
      }
      const plan = await tx.laundryPlan.findUnique({ where: { id: input.planId } });
      if (!plan || !plan.active) throw new ApiError('VALIDATION_FAILED', 'Pick an active plan');
      const price = input.pricePaise === null ? plan.pricePaise : fromPaise(input.pricePaise);
      if (onPlan) {
        await tx.laundryCustomer.update({ where: { id }, data: { planId: plan.id, planPricePaise: price, planEnd: null } });
      } else {
        const updated = await tx.laundryCustomer.update({ where: { id }, data: { planId: plan.id, planPricePaise: price, planStart: fromLocalDate(date), planEnd: null }, include: { plan: true } });
        await this.billCustomer(tx, updated, date);
      }
      return { ok: true };
    });
  }

  // ── Orders (LD-2, LD-3) ─────────────────────────────────────────────

  async orders(userId: string, partnerId: string, q: { status?: LaundryStatus; customerId?: string }) {
    return this.run(userId, partnerId, async (tx) => {
      const date = clockToday();
      const status = q.status;
      const orderBy: Prisma.LaundryOrderOrderByWithRelationInput[] =
        status === 'RECEIVED' ? [{ readyBy: 'asc' }, { orderNo: 'asc' }] : status === 'READY' ? [{ readyAt: 'asc' }] : [{ updatedAt: 'desc' }];
      const orders = await tx.laundryOrder.findMany({
        where: { ...(status ? { status } : {}), ...(q.customerId ? { customerId: q.customerId } : {}) },
        include: { customer: true },
        orderBy,
        take: status === 'RECEIVED' || status === 'READY' ? 300 : 60,
      });
      return orders.map((o) => serializeOrder(o, date));
    });
  }

  private async order(tx: Tx, id: string): Promise<OrderWithCustomer> {
    const o = await tx.laundryOrder.findUnique({ where: { id }, include: { customer: true } });
    if (!o) throw new ApiError('NOT_FOUND', 'Order not found');
    return o;
  }

  async orderDetail(userId: string, partnerId: string, id: string, lang: Language = 'en') {
    return this.run(userId, partnerId, async (tx, p) => {
      const date = clockToday();
      const o = await this.order(tx, id);
      return { ...serializeOrder(o, date), whatsapp: await this.statusMessage(tx, p, o, lang) };
    });
  }

  /** WhatsApp for the order's stage: the slip while received, "ready" once ready. */
  private async statusMessage(tx: Tx, p: Partner, o: OrderWithCustomer, lang: Language): Promise<string | null> {
    if (o.status === 'RECEIVED') {
      return waMeUrl(
        o.customer.phone,
        laundrySlipText({ business: p.businessName, name: o.customer.name, orderNo: laundryOrderNo(o.orderNo), pieces: o.pieces, grams: o.grams, totalPaise: toPaise(o.totalPaise), coveredGrams: o.coveredGrams, readyBy: formatDisplayDate(toLocalDate(o.readyBy)) }, lang),
      );
    }
    if (o.status === 'READY') {
      const c = await this.customer(tx, o.customerId);
      const due = (await this.ledgers(tx, [c], clockToday())).get(c.id)!.balancePaise;
      const s = await tx.laundrySettings.findUnique({ where: { partnerId: p.id } });
      return waMeUrl(c.phone, laundryReadyText({ business: p.businessName, name: c.name, orderNo: laundryOrderNo(o.orderNo), pieces: o.pieces, duePaise: due, upiId: s?.upiId }, lang));
    }
    return null;
  }

  async createOrder(userId: string, partnerId: string, input: LaundryOrderInput, idem: IdempotencyContext, lang: Language = 'en') {
    return this.run(userId, partnerId, (tx, p) =>
      this.idempotent(tx, partnerId, idem, async () => {
        const date = clockToday();
        if (input.readyBy < date) throw new ApiError('DATE_INVALID', 'The ready date cannot be in the past');
        const c = await this.customer(tx, input.customerId);
        await this.billCustomer(tx, c, date);
        const services = await tx.laundryService.findMany({ where: { id: { in: input.items.map((i) => i.serviceId) }, active: true } });
        const items = input.items.map((i) => {
          const s = services.find((x) => x.id === i.serviceId);
          if (!s) throw new ApiError('VALIDATION_FAILED', 'A service on this order is not on the price list');
          if (s.unit === 'PIECE' && i.qty > 500) throw new ApiError('VALIDATION_FAILED', 'Too many pieces');
          return { serviceId: s.id, name: s.name, unit: s.unit, ratePaise: toPaise(s.pricePaise), qty: i.qty };
        });
        const row = this.customerRow(c, (await this.ledgers(tx, [c], date)).get(c.id)!, date);
        const priced = priceLaundryOrder(items, row.onPlan ? (row.quotaLeftGrams ?? 0) : 0);
        const s = await tx.laundrySettings.upsert({ where: { partnerId }, create: { partnerId, lastOrder: 1 }, update: { lastOrder: { increment: 1 } } });
        const grams = items.filter((i) => i.unit === 'KG').reduce((a, i) => a + i.qty, 0);
        const o = await tx.laundryOrder.create({
          data: {
            partnerId,
            customerId: c.id,
            orderNo: s.lastOrder,
            lines: priced.lines as unknown as Prisma.InputJsonValue,
            pieces: input.pieces,
            grams,
            coveredGrams: priced.coveredGrams,
            totalPaise: fromPaise(priced.totalPaise),
            receivedOn: fromLocalDate(date),
            readyBy: fromLocalDate(input.readyBy),
            note: input.note,
            createdBy: userId,
          },
          include: { customer: true },
        });
        if (priced.totalPaise > 0) {
          await tx.laundryCharge.create({
            data: { partnerId, customerId: c.id, kind: 'ORDER', amountPaise: fromPaise(priced.totalPaise), orderId: o.id, dueDate: fromLocalDate(date), note: laundryOrderNo(o.orderNo), createdBy: userId },
          });
        }
        return { id: o.id, orderNo: laundryOrderNo(o.orderNo), totalPaise: priced.totalPaise, coveredGrams: priced.coveredGrams, whatsapp: await this.statusMessage(tx, p, o, lang) };
      }),
    );
  }

  /** Move an order along (or one step back after a wrong tap). Ready returns the WhatsApp text. */
  async setStatus(userId: string, partnerId: string, id: string, status: 'RECEIVED' | 'READY' | 'DELIVERED', lang: Language = 'en') {
    return this.run(userId, partnerId, async (tx, p) => {
      const o = await this.order(tx, id);
      if (o.status === 'CANCELLED') throw new ApiError('VALIDATION_FAILED', 'This order was cancelled');
      const now = new Date();
      const updated = await tx.laundryOrder.update({
        where: { id },
        data: {
          status,
          readyAt: status === 'RECEIVED' ? null : (o.readyAt ?? now),
          deliveredAt: status === 'DELIVERED' ? (o.deliveredAt ?? now) : null,
        },
        include: { customer: true },
      });
      return { ok: true, status, whatsapp: await this.statusMessage(tx, p, updated, lang) };
    });
  }

  /** Cancel an order: its bill is reversed and any plan kg go back to the month. */
  async cancelOrder(userId: string, partnerId: string, id: string, reason: string) {
    return this.run(userId, partnerId, async (tx) => {
      const o = await this.order(tx, id);
      if (o.status === 'CANCELLED') throw new ApiError('ALREADY_REVERSED', 'Already cancelled');
      const charge = await tx.laundryCharge.findFirst({ where: { orderId: id, kind: 'ORDER', reversesChargeId: null } });
      if (charge && !(await tx.laundryCharge.findFirst({ where: { reversesChargeId: charge.id } }))) {
        await this.writeReversal(tx, charge.id, reason, userId);
      }
      await tx.laundryOrder.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
      return { ok: true };
    });
  }

  // ── Plan billing (LD-4) ─────────────────────────────────────────────

  /** Monthly plan bills up to today, from the plan start. On a (re)start only this month is billed. */
  private async billCustomer(tx: Tx, c: CustomerWithPlan, today: LocalDate): Promise<number> {
    if (!c.plan || !c.planStart || c.planPricePaise === null) return 0;
    const planStart = toLocalDate(c.planStart)!;
    const last = await tx.laundryCharge.findFirst({ where: { customerId: c.id, kind: 'PLAN', reversesChargeId: null, periodStart: { gte: c.planStart } }, orderBy: { periodStart: 'desc' } });
    const lastPeriod = last?.periodStart && last.periodEnd ? { start: toLocalDate(last.periodStart)!, end: toLocalDate(last.periodEnd)! } : null;
    let periods = messPeriodsToBill(planStart, toLocalDate(c.planEnd), lastPeriod, today);
    if (!lastPeriod) periods = periods.slice(-1);
    let n = 0;
    for (const period of periods) {
      if (await tx.laundryCharge.findFirst({ where: { customerId: c.id, kind: 'PLAN', periodStart: fromLocalDate(period.start) } })) continue; // reversed months stay reversed
      await tx.laundryCharge.create({
        data: { partnerId: c.partnerId, customerId: c.id, kind: 'PLAN', amountPaise: c.planPricePaise, periodStart: fromLocalDate(period.start), periodEnd: fromLocalDate(period.end), dueDate: fromLocalDate(period.start), note: c.plan.name },
      });
      n++;
    }
    return n;
  }

  private async billPartner(tx: Tx, partnerId: string, today: LocalDate) {
    const customers = await tx.laundryCustomer.findMany({
      where: { partnerId, planId: { not: null }, planStart: { lte: fromLocalDate(today) }, OR: [{ planEnd: null }, { planEnd: { gte: fromLocalDate(today) } }] },
      include: { plan: true },
    });
    let n = 0;
    for (const c of customers) n += await this.billCustomer(tx, c, today);
    return n;
  }

  /** Daily job: bill every plan whose new month started. One transaction per partner. */
  async runDaily(today: LocalDate = clockToday()) {
    const partners = await this.prisma.asSystem((tx) => tx.laundryCustomer.findMany({ where: { planId: { not: null } }, distinct: ['partnerId'], select: { partnerId: true } }));
    let bills = 0;
    const errors: { partnerId: string; message: string }[] = [];
    for (const { partnerId } of partners) {
      try {
        bills += await this.prisma.withPartner(partnerId, (tx) => this.billPartner(tx, partnerId, today), { timeout: 30_000 });
      } catch (e) {
        this.logger.error(`laundry ${partnerId}: ${(e as Error).message}`);
        errors.push({ partnerId, message: (e as Error).message });
      }
    }
    return { laundryPartners: partners.length, laundryBills: bills, laundryErrors: errors };
  }

  // ── Money (LD-5) ────────────────────────────────────────────────────

  async pay(userId: string, partnerId: string, input: LaundryPaymentInput, idem: IdempotencyContext, lang: Language = 'en') {
    return this.run(userId, partnerId, (tx, p) =>
      this.idempotent(tx, partnerId, idem, async () => {
        const c = await this.customer(tx, input.customerId);
        const s = await tx.laundrySettings.upsert({ where: { partnerId }, create: { partnerId, lastReceipt: 1 }, update: { lastReceipt: { increment: 1 } } });
        const receiptNo = messReceiptNo(messReceiptPrefix(p.businessName), s.lastReceipt);
        const pay = await tx.laundryPayment.create({
          data: { partnerId, customerId: c.id, amountPaise: fromPaise(input.amountPaise), method: input.method, paidOn: fromLocalDate(input.paidOn), receiptNo, note: input.note, createdBy: userId },
        });
        const balancePaise = (await this.ledgers(tx, [c], clockToday())).get(c.id)!.balancePaise;
        return {
          id: pay.id,
          receiptNo,
          balancePaise,
          whatsapp: waMeUrl(c.phone, messReceiptText({ business: p.businessName, name: c.name, amountPaise: input.amountPaise, receiptNo, balancePaise }, lang)),
          whatsappGuardian: null,
        };
      }),
    );
  }

  async reversePayment(userId: string, partnerId: string, id: string, reason: string) {
    return this.run(userId, partnerId, async (tx) => {
      const o = await tx.laundryPayment.findUnique({ where: { id } });
      if (!o) throw new ApiError('NOT_FOUND', 'Payment not found');
      if (o.reversesPaymentId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      if (await tx.laundryPayment.findFirst({ where: { reversesPaymentId: id } })) throw new ApiError('ALREADY_REVERSED', 'Already reversed');
      await tx.laundryPayment.create({
        data: { partnerId, customerId: o.customerId, amountPaise: -o.amountPaise, method: o.method, paidOn: fromLocalDate(clockToday()), note: reason, reversesPaymentId: o.id, createdBy: userId },
      });
      return { ok: true };
    });
  }

  private async writeReversal(tx: Tx, chargeId: string, reason: string, userId: string) {
    const o = await tx.laundryCharge.findUniqueOrThrow({ where: { id: chargeId } });
    await tx.laundryCharge.create({
      data: { partnerId: o.partnerId, customerId: o.customerId, kind: o.kind, amountPaise: -o.amountPaise, orderId: o.orderId, periodStart: o.periodStart, periodEnd: o.periodEnd, dueDate: fromLocalDate(clockToday()), note: reason, reversesChargeId: o.id, createdBy: userId },
    });
  }

  /** Reverse a monthly bill (that month gets no quota and is not billed again). Orders are cancelled instead. */
  async reverseCharge(userId: string, partnerId: string, id: string, reason: string) {
    return this.run(userId, partnerId, async (tx) => {
      const o = await tx.laundryCharge.findUnique({ where: { id } });
      if (!o) throw new ApiError('NOT_FOUND', 'Bill not found');
      if (o.reversesChargeId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      if (o.kind === 'ORDER') throw new ApiError('VALIDATION_FAILED', 'Cancel the order instead');
      if (await tx.laundryCharge.findFirst({ where: { reversesChargeId: id } })) throw new ApiError('ALREADY_REVERSED', 'Already reversed');
      await this.writeReversal(tx, id, reason, userId);
      return { ok: true };
    });
  }

  async dues(userId: string, partnerId: string, lang: Language = 'en') {
    return this.run(userId, partnerId, async (tx, p) => {
      const date = clockToday();
      await this.billPartner(tx, partnerId, date);
      const s = await tx.laundrySettings.findUnique({ where: { partnerId } });
      const rows = (await this.rows(tx, date)).filter((r) => r.balancePaise > 0).sort((a, b) => b.balancePaise - a.balancePaise);
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        planName: r.onPlan && r.plan ? r.plan.name : '',
        openOrders: r.openOrders,
        balancePaise: r.balancePaise,
        whatsapp: waMeUrl(r.phone, messReminderText({ business: p.businessName, name: r.name, duePaise: r.balancePaise, upiId: s?.upiId }, lang)),
      }));
    });
  }

}
