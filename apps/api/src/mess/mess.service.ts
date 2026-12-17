import { Injectable, Logger } from '@nestjs/common';
import {
  MEALS,
  hasMessManager,
  messBalance,
  messCounts,
  messMealsFor,
  messMenuText,
  messPeriodsToBill,
  messReceiptNo,
  messReceiptPrefix,
  messReceiptText,
  messReminderText,
  messTomorrow,
  monthBounds,
  packRemaining,
  waMeUrl,
  formatDisplayDate,
  type Language,
  type LocalDate,
  type Meal,
  type MessExtraChargeInput,
  type MessLeaveInput,
  type MessMemberCreateInput,
  type MessMemberDay,
  type MessMemberInput,
  type MessMenuInput,
  type MessPaymentInput,
  type MessPlanChangeInput,
  type MessPlanInput,
  type MessPunchInput,
} from '@pgos/shared';
import { Prisma, type MessMember, type MessPlan, type Partner } from '@prisma/client';
import { ApiError } from '../common/api-error';
import { today as clockToday } from '../common/clock';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import type { IdempotencyContext } from '../common/idempotency';
import { PlatformService } from '../platform/platform.service';
import { PrismaService, type Tx } from '../prisma/prisma.service';

type MemberWithPlan = MessMember & { plan: MessPlan };

function serializePlan(p: MessPlan) {
  return { id: p.id, name: p.name, kind: p.kind, pricePaise: toPaise(p.pricePaise), meals: p.meals as Meal[], mealCount: p.mealCount, active: p.active };
}

/**
 * Mess Manager (MS-x) for MESS and TIFFIN partners. Every call checks that the login phone owns
 * the partner, then runs inside `withPartner` so RLS only shows that partner's rows.
 */
@Injectable()
export class MessService {
  private readonly logger = new Logger('Mess');

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformService,
  ) {}

  private async run<T>(userId: string, partnerId: string, fn: (tx: Tx, p: Partner) => Promise<T>): Promise<T> {
    const phone = await this.platform.userPhone(userId);
    const p = await this.prisma.asSystem((tx) => tx.partner.findUnique({ where: { id: partnerId } }));
    if (!p || p.phone !== phone) throw new ApiError('NOT_FOUND', 'Business not found');
    if (!hasMessManager(p.category)) throw new ApiError('VALIDATION_FAILED', 'Mess Manager is for mess and tiffin businesses');
    return this.prisma.withPartner(partnerId, (tx) => fn(tx, p), { timeout: 20_000 });
  }

  /** At most once per (partner, key), inside the caller's transaction. */
  private async idempotent<T>(tx: Tx, partnerId: string, idem: IdempotencyContext, fn: () => Promise<T>): Promise<T> {
    const inserted = await tx.$queryRaw<{ key: string }[]>`
      INSERT INTO mess_idempotency_keys (partner_id, key, path, request_hash, response_body)
      VALUES (${partnerId}::uuid, ${idem.key}::uuid, ${idem.path}, ${idem.requestHash}, '{}'::jsonb)
      ON CONFLICT (partner_id, key) DO NOTHING RETURNING key`;
    if (inserted.length === 0) {
      const existing = await tx.messIdempotencyKey.findUniqueOrThrow({ where: { partnerId_key: { partnerId, key: idem.key } } });
      if (existing.requestHash !== idem.requestHash || existing.path !== idem.path) throw new ApiError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different request');
      return existing.responseBody as T;
    }
    const result = await fn();
    await tx.messIdempotencyKey.update({
      where: { partnerId_key: { partnerId, key: idem.key } },
      data: { responseBody: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue },
    });
    return result;
  }

  // ── Loading ─────────────────────────────────────────────────────────

  /** Balances, cards left and leave for a set of members in four queries. */
  private async ledgers(tx: Tx, memberIds: string[], date: LocalDate) {
    const [charges, payments, punches, leaves] = await Promise.all([
      tx.messCharge.findMany({ where: { memberId: { in: memberIds } }, select: { memberId: true, amountPaise: true, meals: true } }),
      tx.messPayment.findMany({ where: { memberId: { in: memberIds } }, select: { memberId: true, amountPaise: true } }),
      tx.messPunch.groupBy({ by: ['memberId'], where: { memberId: { in: memberIds } }, _count: { _all: true } }),
      tx.messLeave.findMany({ where: { memberId: { in: memberIds }, date: { in: [fromLocalDate(date), fromLocalDate(messTomorrow(date))] } } }),
    ]);
    const out = new Map<string, { balancePaise: number; mealsBought: number; mealsServed: number; leave: Meal[]; leaveTomorrow: Meal[] }>();
    for (const id of memberIds) out.set(id, { balancePaise: 0, mealsBought: 0, mealsServed: 0, leave: [], leaveTomorrow: [] });
    const byMember = <R extends { memberId: string }>(rows: R[]) => {
      const m = new Map<string, R[]>();
      for (const r of rows) m.set(r.memberId, [...(m.get(r.memberId) ?? []), r]);
      return m;
    };
    const cm = byMember(charges), pm = byMember(payments);
    for (const id of memberIds) {
      const o = out.get(id)!;
      const c = (cm.get(id) ?? []).map((r) => ({ amountPaise: toPaise(r.amountPaise), meals: r.meals }));
      const p = (pm.get(id) ?? []).map((r) => ({ amountPaise: toPaise(r.amountPaise) }));
      o.balancePaise = messBalance(c, p);
      o.mealsBought = c.reduce((a, r) => a + r.meals, 0);
    }
    for (const g of punches) out.get(g.memberId)!.mealsServed = g._count._all;
    for (const l of leaves) {
      const o = out.get(l.memberId)!;
      if (toLocalDate(l.date) === date) o.leave = l.meals as Meal[];
      else o.leaveTomorrow = l.meals as Meal[];
    }
    return out;
  }

  private memberRow(m: MemberWithPlan, l: { balancePaise: number; mealsBought: number; mealsServed: number; leave: Meal[]; leaveTomorrow: Meal[] }) {
    return {
      id: m.id,
      name: m.name,
      phone: m.phone,
      guardianName: m.guardianName,
      guardianPhone: m.guardianPhone,
      address: m.address,
      note: m.note,
      plan: serializePlan(m.plan),
      pricePaise: toPaise(m.pricePaise),
      startDate: toLocalDate(m.startDate),
      endDate: toLocalDate(m.endDate),
      balancePaise: l.balancePaise,
      mealsLeft: m.plan.kind === 'PACK' ? packRemaining(l.mealsBought, l.mealsServed) : null,
      leave: l.leave,
      leaveTomorrow: l.leaveTomorrow,
    };
  }

  private dayOf(row: ReturnType<MessService['memberRow']>, leave: Meal[]): MessMemberDay {
    return { kind: row.plan.kind, meals: row.plan.meals, startDate: row.startDate, endDate: row.endDate, leave, remaining: row.mealsLeft ?? undefined };
  }

  private async rows(tx: Tx, date: LocalDate, where: Prisma.MessMemberWhereInput = {}) {
    const members = await tx.messMember.findMany({ where, include: { plan: true }, orderBy: { name: 'asc' } });
    const l = await this.ledgers(tx, members.map((m) => m.id), date);
    return members.map((m) => this.memberRow(m, l.get(m.id)!));
  }

  // ── Home and day ────────────────────────────────────────────────────

  async home(userId: string, partnerId: string) {
    return this.run(userId, partnerId, async (tx, p) => {
      const date = clockToday();
      await this.billPartner(tx, partnerId, date);
      const rows = await this.rows(tx, date);
      const active = rows.filter((r) => !r.endDate || r.endDate >= date);
      const { start, end } = monthBounds(date);
      const collected = await tx.messPayment.aggregate({ where: { paidOn: { gte: fromLocalDate(start), lte: fromLocalDate(end) } }, _sum: { amountPaise: true } });
      const dues = rows.filter((r) => r.balancePaise > 0);
      const settings = await tx.messSettings.findUnique({ where: { partnerId } });
      const plans = await tx.messPlan.count({ where: { active: true } });
      return {
        business: { id: p.id, name: p.businessName, category: p.category },
        date,
        today: messCounts(active.map((r) => this.dayOf(r, r.leave)), date),
        tomorrow: messCounts(active.map((r) => this.dayOf(r, r.leaveTomorrow)), messTomorrow(date)),
        members: active.filter((r) => r.startDate <= date).length,
        dueCount: dues.length,
        duePaise: dues.reduce((a, r) => a + r.balancePaise, 0),
        collectedThisMonthPaise: toPaise(collected._sum.amountPaise ?? 0n),
        upiId: settings?.upiId ?? null,
        activePlans: plans,
        mealsServed: this.mealsOf(active),
      };
    });
  }

  private mealsOf(rows: { plan: { meals: Meal[] } }[]): Meal[] {
    return MEALS.filter((m) => rows.some((r) => r.plan.meals.includes(m)));
  }

  /** The day sheet: who eats which meal, leave, card punches (MS-2). */
  async day(userId: string, partnerId: string, date: LocalDate = clockToday()) {
    return this.run(userId, partnerId, async (tx, p) => {
      const all = await this.rows(tx, date);
      const rows = all.filter((r) => r.startDate <= date && (!r.endDate || date <= r.endDate));
      const punches = await tx.messPunch.findMany({ where: { date: fromLocalDate(date) } });
      const menu = await tx.messMenu.findMany({ where: { date: fromLocalDate(date) } });
      const served = new Map<string, Meal[]>();
      for (const x of punches) served.set(x.memberId, [...(served.get(x.memberId) ?? []), x.meal as Meal]);
      const plansMeals = await tx.messPlan.findMany({ where: { active: true }, select: { meals: true } });
      const meals = MEALS.filter((m) => plansMeals.some((x) => x.meals.includes(m)) || rows.some((r) => r.plan.meals.includes(m)));
      return {
        date,
        meals,
        counts: messCounts(rows.map((r) => this.dayOf(r, r.leave)), date),
        members: rows.map((r) => ({
          id: r.id,
          name: r.name,
          address: r.address,
          planName: r.plan.name,
          kind: r.plan.kind,
          meals: r.plan.meals,
          leave: r.leave,
          eating: messMealsFor(this.dayOf(r, r.leave), date),
          served: served.get(r.id) ?? [],
          mealsLeft: r.mealsLeft,
        })),
        menu: MEALS.map((m) => ({ meal: m, text: menu.find((x) => x.meal === m)?.text ?? '' })),
        menuShare: messMenuText({ business: p.businessName, date: formatDisplayDate(date), items: menu.map((x) => ({ meal: x.meal as Meal, text: x.text })).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal)) }),
      };
    });
  }

  async setLeave(userId: string, partnerId: string, input: MessLeaveInput) {
    return this.run(userId, partnerId, async (tx) => {
      await this.member(tx, input.memberId);
      const where = { memberId_date: { memberId: input.memberId, date: fromLocalDate(input.date) } };
      if (input.meals.length === 0) await tx.messLeave.deleteMany({ where: { memberId: input.memberId, date: fromLocalDate(input.date) } });
      else await tx.messLeave.upsert({ where, create: { partnerId, memberId: input.memberId, date: fromLocalDate(input.date), meals: input.meals }, update: { meals: input.meals } });
      return { ok: true };
    });
  }

  async punch(userId: string, partnerId: string, input: MessPunchInput) {
    return this.run(userId, partnerId, async (tx) => {
      const m = await this.member(tx, input.memberId);
      if (m.plan.kind !== 'PACK') throw new ApiError('VALIDATION_FAILED', 'Only meal cards are punched');
      const key = { memberId: input.memberId, date: fromLocalDate(input.date), meal: input.meal };
      if (!input.served) {
        await tx.messPunch.deleteMany({ where: key });
      } else {
        const l = (await this.ledgers(tx, [m.id], input.date)).get(m.id)!;
        const exists = await tx.messPunch.findFirst({ where: key });
        if (!exists) {
          if (packRemaining(l.mealsBought, l.mealsServed) <= 0) throw new ApiError('VALIDATION_FAILED', 'No meals left on this card');
          await tx.messPunch.create({ data: { partnerId, ...key } });
        }
      }
      const l = (await this.ledgers(tx, [m.id], input.date)).get(m.id)!;
      return { mealsLeft: packRemaining(l.mealsBought, l.mealsServed) };
    });
  }

  async setMenu(userId: string, partnerId: string, input: MessMenuInput) {
    return this.run(userId, partnerId, async (tx) => {
      const where = { partnerId_date_meal: { partnerId, date: fromLocalDate(input.date), meal: input.meal } };
      if (!input.text) await tx.messMenu.deleteMany({ where: { partnerId, date: fromLocalDate(input.date), meal: input.meal } });
      else await tx.messMenu.upsert({ where, create: { partnerId, date: fromLocalDate(input.date), meal: input.meal, text: input.text }, update: { text: input.text } });
      return { ok: true };
    });
  }

  // ── Plans ───────────────────────────────────────────────────────────

  async plans(userId: string, partnerId: string) {
    return this.run(userId, partnerId, async (tx) => {
      const plans = await tx.messPlan.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'asc' }], include: { _count: { select: { members: { where: { endDate: null } } } } } });
      return plans.map((p) => ({ ...serializePlan(p), members: p._count.members }));
    });
  }

  async savePlan(userId: string, partnerId: string, input: MessPlanInput, id?: string) {
    return this.run(userId, partnerId, async (tx) => {
      const data = { name: input.name, kind: input.kind, pricePaise: fromPaise(input.pricePaise), meals: input.meals, mealCount: input.mealCount, active: input.active };
      if (!id) return serializePlan(await tx.messPlan.create({ data: { partnerId, ...data } }));
      const before = await tx.messPlan.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Plan not found');
      if (before.kind !== input.kind && (await tx.messMember.count({ where: { planId: id } }))) {
        throw new ApiError('VALIDATION_FAILED', 'Members are on this plan; make a new plan instead of changing its type');
      }
      return serializePlan(await tx.messPlan.update({ where: { id }, data }));
    });
  }

  // ── Members ─────────────────────────────────────────────────────────

  private async member(tx: Tx, id: string): Promise<MemberWithPlan> {
    const m = await tx.messMember.findUnique({ where: { id }, include: { plan: true } });
    if (!m) throw new ApiError('NOT_FOUND', 'Member not found');
    return m;
  }

  async members(userId: string, partnerId: string, status: 'active' | 'left' = 'active') {
    return this.run(userId, partnerId, async (tx) => {
      const date = clockToday();
      const where: Prisma.MessMemberWhereInput = status === 'active' ? { OR: [{ endDate: null }, { endDate: { gte: fromLocalDate(date) } }] } : { endDate: { lt: fromLocalDate(date) } };
      return this.rows(tx, date, where);
    });
  }

  async memberDetail(userId: string, partnerId: string, id: string) {
    return this.run(userId, partnerId, (tx) => this.detailIn(tx, id));
  }

  private async detailIn(tx: Tx, id: string) {
    const date = clockToday();
    const m = await this.member(tx, id);
    const row = this.memberRow(m, (await this.ledgers(tx, [id], date)).get(id)!);
    const [charges, payments] = await Promise.all([
      tx.messCharge.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' } }),
      tx.messPayment.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' } }),
    ]);
    const reversedC = new Set(charges.map((c) => c.reversesChargeId).filter(Boolean));
    const reversedP = new Set(payments.map((c) => c.reversesPaymentId).filter(Boolean));
    const entries = [
      ...charges.map((c) => ({ type: 'CHARGE' as const, id: c.id, kind: c.kind, date: toLocalDate(c.dueDate), amountPaise: toPaise(c.amountPaise), periodStart: toLocalDate(c.periodStart), periodEnd: toLocalDate(c.periodEnd), meals: c.meals, note: c.note, reversal: !!c.reversesChargeId, reversed: reversedC.has(c.id), at: c.createdAt.toISOString() })),
      ...payments.map((p) => ({ type: 'PAYMENT' as const, id: p.id, method: p.method, date: toLocalDate(p.paidOn), amountPaise: toPaise(p.amountPaise), receiptNo: p.receiptNo, note: p.note, reversal: !!p.reversesPaymentId, reversed: reversedP.has(p.id), at: p.createdAt.toISOString() })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return { ...row, entries };
  }

  /** Owner check for a student connect link: the member, and the business it belongs to. */
  async memberForLink(userId: string, partnerId: string, id: string) {
    return this.run(userId, partnerId, async (tx, p) => {
      const m = await this.member(tx, id);
      return { partner: { id: p.id, businessName: p.businessName }, member: { id: m.id, name: m.name, phone: m.phone } };
    });
  }

  /**
   * The student portal's view of one member (read-only). The caller has already checked that the
   * signed-in student is linked to this member; RLS still limits the transaction to this partner.
   */
  async studentView(partnerId: string, memberId: string) {
    const p = await this.prisma.asSystem((tx) => tx.partner.findUnique({ where: { id: partnerId } }));
    if (!p) throw new ApiError('NOT_FOUND', 'Business not found');
    return this.prisma.withPartner(partnerId, async (tx) => {
      const date = clockToday();
      const d = await this.detailIn(tx, memberId);
      const [menu, settings] = await Promise.all([
        tx.messMenu.findMany({ where: { date: fromLocalDate(date) } }),
        tx.messSettings.findUnique({ where: { partnerId } }),
      ]);
      return {
        business: { name: p.businessName, slug: p.slug, phone: p.contactPhone, category: p.category, upiId: settings?.upiId ?? null },
        member: {
          plan: { name: d.plan.name, kind: d.plan.kind, meals: d.plan.meals },
          pricePaise: d.pricePaise,
          startDate: d.startDate,
          endDate: d.endDate,
          balancePaise: d.balancePaise,
          mealsLeft: d.mealsLeft,
          leaveToday: d.leave,
          leaveTomorrow: d.leaveTomorrow,
        },
        menuToday: MEALS.flatMap((meal) => {
          const m = menu.find((x) => x.meal === meal);
          return m ? [{ meal, text: m.text }] : [];
        }),
        payments: d.entries.filter((e) => e.type === 'PAYMENT' && !e.reversal && !e.reversed).slice(0, 12).map((e) => ({ date: e.date, amountPaise: e.amountPaise, method: (e as { method: string }).method, receiptNo: (e as { receiptNo: string | null }).receiptNo })),
      };
    });
  }

  async createMember(userId: string, partnerId: string, input: MessMemberCreateInput, idem: IdempotencyContext) {
    return this.run(userId, partnerId, (tx) =>
      this.idempotent(tx, partnerId, idem, async () => {
        const plan = await tx.messPlan.findUnique({ where: { id: input.planId } });
        if (!plan || !plan.active) throw new ApiError('VALIDATION_FAILED', 'Pick an active plan');
        const m = await tx.messMember.create({
          data: {
            partnerId,
            name: input.name,
            phone: input.phone,
            guardianName: input.guardianName,
            guardianPhone: input.guardianPhone,
            address: input.address,
            note: input.note,
            planId: plan.id,
            pricePaise: input.pricePaise === null ? plan.pricePaise : fromPaise(input.pricePaise),
            startDate: fromLocalDate(input.startDate),
          },
          include: { plan: true },
        });
        if (plan.kind === 'PACK') await this.chargeCard(tx, m, input.startDate, userId);
        else await this.billMember(tx, m, clockToday(), true);
        return { id: m.id };
      }),
    );
  }

  async updateMember(userId: string, partnerId: string, id: string, input: MessMemberInput) {
    return this.run(userId, partnerId, async (tx) => {
      await this.member(tx, id);
      await tx.messMember.update({ where: { id }, data: { ...input } });
      return { ok: true };
    });
  }

  /** Plan and price change from the next bill; a new card is bought separately. */
  async changePlan(userId: string, partnerId: string, id: string, input: MessPlanChangeInput) {
    return this.run(userId, partnerId, async (tx) => {
      await this.member(tx, id);
      const plan = await tx.messPlan.findUnique({ where: { id: input.planId } });
      if (!plan || !plan.active) throw new ApiError('VALIDATION_FAILED', 'Pick an active plan');
      await tx.messMember.update({ where: { id }, data: { planId: plan.id, pricePaise: input.pricePaise === null ? plan.pricePaise : fromPaise(input.pricePaise) } });
      return { ok: true };
    });
  }

  async stop(userId: string, partnerId: string, id: string, endDate: LocalDate | null) {
    return this.run(userId, partnerId, async (tx) => {
      const m = await this.member(tx, id);
      if (endDate && endDate < toLocalDate(m.startDate)) throw new ApiError('DATE_INVALID', 'The last day cannot be before the start date');
      await tx.messMember.update({ where: { id }, data: { endDate: endDate ? fromLocalDate(endDate) : null } });
      if (!endDate) await this.billMember(tx, { ...m, endDate: null }, clockToday(), true);
      return { ok: true };
    });
  }

  /** Buy a new meal card at the member's price (MS-1). */
  async buyCard(userId: string, partnerId: string, id: string, idem: IdempotencyContext) {
    return this.run(userId, partnerId, (tx) =>
      this.idempotent(tx, partnerId, idem, async () => {
        const m = await this.member(tx, id);
        if (m.plan.kind !== 'PACK') throw new ApiError('VALIDATION_FAILED', 'This member is on a monthly plan');
        await this.chargeCard(tx, m, clockToday(), userId);
        return { ok: true };
      }),
    );
  }

  private async chargeCard(tx: Tx, m: MemberWithPlan, date: LocalDate, userId: string | null) {
    await tx.messCharge.create({
      data: { partnerId: m.partnerId, memberId: m.id, kind: 'PACK', amountPaise: m.pricePaise, meals: m.plan.mealCount ?? 0, dueDate: fromLocalDate(date), note: m.plan.name, createdBy: userId },
    });
  }

  // ── Billing (MS-3) ──────────────────────────────────────────────────

  /**
   * Monthly bills up to today. On joining (`joining`), only the month that contains today is
   * billed: earlier months of a back-dated member are assumed settled outside the app.
   */
  private async billMember(tx: Tx, m: MemberWithPlan, today: LocalDate, joining = false): Promise<number> {
    if (m.plan.kind !== 'MONTHLY') return 0;
    const last = await tx.messCharge.findFirst({ where: { memberId: m.id, kind: 'PLAN', reversesChargeId: null }, orderBy: { periodStart: 'desc' } });
    const lastPeriod = last?.periodStart && last.periodEnd ? { start: toLocalDate(last.periodStart), end: toLocalDate(last.periodEnd) } : null;
    let periods = messPeriodsToBill(toLocalDate(m.startDate), toLocalDate(m.endDate), lastPeriod, today);
    if (joining && !lastPeriod) periods = periods.slice(-1);
    let n = 0;
    for (const period of periods) {
      const exists = await tx.messCharge.findFirst({ where: { memberId: m.id, kind: 'PLAN', periodStart: fromLocalDate(period.start) } });
      if (exists) continue; // a reversed month is not billed again
      await tx.messCharge.create({
        data: { partnerId: m.partnerId, memberId: m.id, kind: 'PLAN', amountPaise: m.pricePaise, periodStart: fromLocalDate(period.start), periodEnd: fromLocalDate(period.end), dueDate: fromLocalDate(period.start), note: m.plan.name },
      });
      n++;
    }
    return n;
  }

  private async billPartner(tx: Tx, partnerId: string, today: LocalDate) {
    const members = await tx.messMember.findMany({
      where: { partnerId, plan: { kind: 'MONTHLY' }, startDate: { lte: fromLocalDate(today) }, OR: [{ endDate: null }, { endDate: { gte: fromLocalDate(today) } }] },
      include: { plan: true },
    });
    let n = 0;
    for (const m of members) n += await this.billMember(tx, m, today);
    return n;
  }

  /** Daily job: bill every mess member whose new month started. One transaction per partner. */
  async runDaily(today: LocalDate = clockToday()) {
    const partners = await this.prisma.asSystem((tx) => tx.messMember.findMany({ distinct: ['partnerId'], select: { partnerId: true } }));
    let bills = 0;
    const errors: { partnerId: string; message: string }[] = [];
    for (const { partnerId } of partners) {
      try {
        bills += await this.prisma.withPartner(partnerId, (tx) => this.billPartner(tx, partnerId, today), { timeout: 30_000 });
      } catch (e) {
        this.logger.error(`mess ${partnerId}: ${(e as Error).message}`);
        errors.push({ partnerId, message: (e as Error).message });
      }
    }
    return { messPartners: partners.length, messBills: bills, messErrors: errors };
  }

  // ── Money (MS-4) ────────────────────────────────────────────────────

  async pay(userId: string, partnerId: string, input: MessPaymentInput, idem: IdempotencyContext, lang: Language = 'en') {
    return this.run(userId, partnerId, (tx, p) =>
      this.idempotent(tx, partnerId, idem, async () => {
        const m = await this.member(tx, input.memberId);
        const s = await tx.messSettings.upsert({ where: { partnerId }, create: { partnerId, lastReceipt: 1 }, update: { lastReceipt: { increment: 1 } } });
        const receiptNo = messReceiptNo(messReceiptPrefix(p.businessName), s.lastReceipt);
        const pay = await tx.messPayment.create({
          data: { partnerId, memberId: m.id, amountPaise: fromPaise(input.amountPaise), method: input.method, paidOn: fromLocalDate(input.paidOn), receiptNo, note: input.note, createdBy: userId },
        });
        const balancePaise = (await this.ledgers(tx, [m.id], clockToday())).get(m.id)!.balancePaise;
        const base = { business: p.businessName, name: m.name, amountPaise: input.amountPaise, receiptNo, balancePaise };
        return {
          id: pay.id,
          receiptNo,
          balancePaise,
          whatsapp: waMeUrl(m.phone, messReceiptText(base, lang)),
          whatsappGuardian: m.guardianPhone ? waMeUrl(m.guardianPhone, messReceiptText({ ...base, guardianName: m.guardianName || m.name }, lang)) : null,
        };
      }),
    );
  }

  async reversePayment(userId: string, partnerId: string, id: string, reason: string) {
    return this.run(userId, partnerId, async (tx) => {
      const o = await tx.messPayment.findUnique({ where: { id } });
      if (!o) throw new ApiError('NOT_FOUND', 'Payment not found');
      if (o.reversesPaymentId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      if (await tx.messPayment.findFirst({ where: { reversesPaymentId: id } })) throw new ApiError('ALREADY_REVERSED', 'Already reversed');
      await tx.messPayment.create({
        data: { partnerId, memberId: o.memberId, amountPaise: -o.amountPaise, method: o.method, paidOn: fromLocalDate(clockToday()), note: reason, reversesPaymentId: o.id, createdBy: userId },
      });
      return { ok: true };
    });
  }

  async extraCharge(userId: string, partnerId: string, input: MessExtraChargeInput, idem: IdempotencyContext) {
    return this.run(userId, partnerId, (tx) =>
      this.idempotent(tx, partnerId, idem, async () => {
        await this.member(tx, input.memberId);
        const c = await tx.messCharge.create({
          data: { partnerId, memberId: input.memberId, kind: 'EXTRA', amountPaise: fromPaise(input.amountPaise), dueDate: fromLocalDate(input.date), note: input.note, createdBy: userId },
        });
        return { id: c.id };
      }),
    );
  }

  /** Reverse a bill or a card. A reversed month is not billed again by the job. */
  async reverseCharge(userId: string, partnerId: string, id: string, reason: string) {
    return this.run(userId, partnerId, async (tx) => {
      const o = await tx.messCharge.findUnique({ where: { id } });
      if (!o) throw new ApiError('NOT_FOUND', 'Bill not found');
      if (o.reversesChargeId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      if (await tx.messCharge.findFirst({ where: { reversesChargeId: id } })) throw new ApiError('ALREADY_REVERSED', 'Already reversed');
      await tx.messCharge.create({
        data: { partnerId, memberId: o.memberId, kind: o.kind, amountPaise: -o.amountPaise, meals: -o.meals, periodStart: o.periodStart, periodEnd: o.periodEnd, dueDate: fromLocalDate(clockToday()), note: reason, reversesChargeId: o.id, createdBy: userId },
      });
      return { ok: true };
    });
  }

  async dues(userId: string, partnerId: string, lang: Language = 'en') {
    return this.run(userId, partnerId, async (tx, p) => {
      const date = clockToday();
      await this.billPartner(tx, partnerId, date);
      const s = await tx.messSettings.findUnique({ where: { partnerId } });
      const rows = (await this.rows(tx, date)).filter((r) => r.balancePaise > 0).sort((a, b) => b.balancePaise - a.balancePaise);
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        planName: r.plan.name,
        balancePaise: r.balancePaise,
        endDate: r.endDate,
        whatsapp: waMeUrl(r.phone, messReminderText({ business: p.businessName, name: r.name, duePaise: r.balancePaise, upiId: s?.upiId }, lang)),
        whatsappGuardian: r.guardianPhone ? waMeUrl(r.guardianPhone, messReminderText({ business: p.businessName, name: r.guardianName || r.name, duePaise: r.balancePaise, upiId: s?.upiId }, lang)) : null,
      }));
    });
  }

  async settings(userId: string, partnerId: string, upiId: string | null) {
    return this.run(userId, partnerId, async (tx) => {
      await tx.messSettings.upsert({ where: { partnerId }, create: { partnerId, upiId }, update: { upiId } });
      return { ok: true };
    });
  }
}

