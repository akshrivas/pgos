import { now, today as clockToday } from '../common/clock';
import { Inject, Injectable } from '@nestjs/common';
import {
  can,
  depositBalance,
  formatDisplayDate,
  formatINR,
  guardianSalutation,
  formatReceiptNo,
  istStartOfDay,
  receiptUrl,
  renderTemplate,
  resolveOrgSettings,
  templateFor,
  todayIST,
  toISTDate,
  waMeUrl,
  type ChargeCreateInput,
  type PaymentCreateInput,
  type PaymentListQuery,
  type ReverseInput,
} from '@pgos/shared';
import type { Payment } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import { runIdempotent, type IdempotencyContext } from '../common/idempotency';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { loadLedger, loadLedgers } from '../tenants/ledger';
import { nextReceiptNo, syncAllocations } from './allocations';

export function serializePayment(p: Payment & { receivedByUser?: { name: string | null } | null }) {
  return {
    id: p.id,
    stayId: p.stayId,
    propertyId: p.propertyId,
    amountPaise: toPaise(p.amountPaise),
    method: p.method,
    purpose: p.purpose,
    reference: p.reference,
    receivedAt: p.receivedAt.toISOString(),
    receivedOn: toISTDate(p.receivedAt),
    receivedBy: p.receivedBy,
    receiptNo: p.receiptNo,
    reversesPaymentId: p.reversesPaymentId,
    reason: p.reason,
  };
}

/** FR-5.1–5.8 payments, FR-4.4 one-off charges, FR-6.2 deposits. */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private async getStay(tx: Tx, ctx: OrgContext, stayId: string) {
    const stay = await tx.stay.findUnique({ where: { id: stayId }, include: { tenant: true, property: true } });
    if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
    assertPropertyAccess(ctx, stay.propertyId);
    return stay;
  }

  /**
   * FR-5.1: record a payment with a gap-free receipt number and a public
   * receipt link, at most once per Idempotency-Key (the key is also the
   * payment's client_uuid). DUES payments settle the oldest charge first;
   * DEPOSIT payments go to the deposit ledger (FR-6.2).
   */
  async create(ctx: OrgContext, input: PaymentCreateInput, idem: IdempotencyContext) {
    const today = clockToday();
    if (input.receivedOn && input.receivedOn > today) throw new ApiError('DATE_INVALID', 'A payment cannot be in the future');
    return this.prisma.withOrg(ctx.orgId, (tx) =>
      runIdempotent(tx, ctx.orgId, idem, async () => {
        const stay = await this.getStay(tx, ctx, input.stayId);
        const receiptNo = formatReceiptNo(stay.property.receiptPrefix, await nextReceiptNo(tx, stay.propertyId));
        const receivedAt = input.receivedOn && input.receivedOn !== today ? new Date(istStartOfDay(input.receivedOn).getTime() + 12 * 3600_000) : now();
        const payment = await tx.payment.create({
          data: {
            orgId: ctx.orgId,
            propertyId: stay.propertyId,
            stayId: stay.id,
            amountPaise: fromPaise(input.amountPaise),
            method: input.method,
            purpose: input.purpose,
            reference: input.reference ?? null,
            receivedAt,
            receivedBy: ctx.userId,
            receiptNo,
            receiptToken: randomBytes(24).toString('base64url'),
            clientUuid: idem.key,
          },
        });
        if (input.purpose === 'DEPOSIT') {
          await tx.depositEntry.create({
            data: { orgId: ctx.orgId, stayId: stay.id, type: 'COLLECTED', amountPaise: payment.amountPaise, paymentId: payment.id, method: input.method, createdBy: ctx.userId },
          });
        }
        const ledger = await syncAllocations(tx, ctx.orgId, stay.id, today);
        await this.audit.write(tx, ctx, { action: 'payment.create', entity: 'payments', entityId: payment.id, after: serializePayment(payment) });
        return {
          payment: serializePayment(payment),
          receiptUrl: receiptUrl(this.config.PUBLIC_BASE_URL, payment.receiptToken!),
          balancePaise: ledger.state.balancePaise,
          ...(await this.receiptMessages(tx, ctx.orgId, stay.tenant, stay.property.name, payment, ledger.state.balancePaise)),
        };
      }),
    );
  }

  /** FR-10.5: the Owner's edited templates. */
  private async templateOverrides(tx: Tx, orgId: string) {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
    return resolveOrgSettings(org.settings).messageTemplates;
  }

  /** The receipt for the tenant, and for the parent when the tenant has a parent's number (Kota hostels). */
  private async receiptMessages(
    tx: Tx,
    orgId: string,
    tenant: { name: string; phone: string; language: 'en' | 'hi'; emergencyName: string | null; emergencyPhone: string | null },
    pgName: string,
    payment: Payment,
    balance: number,
  ) {
    const overrides = await this.templateOverrides(tx, orgId);
    const values = {
      amount: formatINR(toPaise(payment.amountPaise)),
      receipt_no: payment.receiptNo ?? '',
      receipt_link: receiptUrl(this.config.PUBLIC_BASE_URL, payment.receiptToken!),
      balance: formatINR(Math.max(0, balance)),
      pg_name: pgName,
    };
    const text = renderTemplate(templateFor('RECEIPT', tenant.language, overrides), { ...values, name: tenant.name.split(' ')[0] ?? tenant.name });
    let whatsappGuardian: { text: string; url: string } | null = null;
    if (tenant.emergencyPhone) {
      const parentText = renderTemplate(templateFor('RECEIPT_GUARDIAN', tenant.language, overrides), {
        ...values,
        name: tenant.name,
        guardian_name: guardianSalutation(tenant.emergencyName, tenant.language),
      });
      whatsappGuardian = { text: parentText, url: waMeUrl(tenant.emergencyPhone, parentText) };
    }
    return { whatsapp: { text, url: waMeUrl(tenant.phone, text) }, whatsappGuardian };
  }

  /** FR-5.7: Owner reverses a payment with a reason; the receipt page then shows Cancelled. */
  async reverse(ctx: OrgContext, paymentId: string, input: ReverseInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const original = await tx.payment.findUnique({ where: { id: paymentId }, include: { reversedBy: true } });
      if (!original) throw new ApiError('NOT_FOUND', 'Payment not found');
      assertPropertyAccess(ctx, original.propertyId);
      if (original.reversesPaymentId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      if (original.reversedBy.length) throw new ApiError('ALREADY_REVERSED', 'This payment is already reversed');
      if (original.method === 'DEPOSIT_ADJUST') throw new ApiError('VALIDATION_FAILED', 'Deposit adjustments are reversed with the settlement');

      const reversal = await tx.payment.create({
        data: {
          orgId: ctx.orgId,
          propertyId: original.propertyId,
          stayId: original.stayId,
          amountPaise: -original.amountPaise,
          method: original.method,
          purpose: original.purpose,
          receivedAt: now(),
          receivedBy: ctx.userId,
          reversesPaymentId: original.id,
          reason: input.reason,
          clientUuid: crypto.randomUUID(),
        },
      });
      if (original.purpose === 'DEPOSIT') {
        // The deposit ledger only grows by COLLECTED entries; a cancelled deposit payment is taken back out.
        await tx.depositEntry.create({
          data: {
            orgId: ctx.orgId,
            stayId: original.stayId,
            type: 'DEDUCTED',
            amountPaise: original.amountPaise,
            paymentId: reversal.id,
            note: `Reversal of receipt ${original.receiptNo}: ${input.reason}`,
            createdBy: ctx.userId,
          },
        });
      }
      await syncAllocations(tx, ctx.orgId, original.stayId);
      await this.audit.write(tx, ctx, {
        action: 'payment.reverse',
        entity: 'payments',
        entityId: original.id,
        before: serializePayment(original),
        after: { reversalId: reversal.id, reason: input.reason },
      });
      return { reversal: serializePayment(reversal) };
    });
  }

  /** FR-5.8 / FR-9.3: payments by date range, collector and property. */
  async list(ctx: OrgContext, q: PaymentListQuery) {
    if (q.propertyId) assertPropertyAccess(ctx, q.propertyId);
    const rows = await this.prisma.withOrg(ctx.orgId, (tx) =>
      tx.payment.findMany({
        where: {
          propertyId: q.propertyId ?? propertyScope(ctx),
          receivedBy: q.by,
          receivedAt: {
            gte: q.from ? istStartOfDay(q.from) : undefined,
            lt: q.to ? istStartOfDay(q.to < '9999-12-31' ? nextDay(q.to) : q.to) : undefined,
          },
        },
        orderBy: { receivedAt: 'desc' },
        take: 500,
        include: { stay: { include: { tenant: { select: { id: true, name: true } } } } },
      }),
    );
    const userIds = [...new Set(rows.map((r) => r.receivedBy))];
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    const reversed = new Set(rows.filter((r) => r.reversesPaymentId).map((r) => r.reversesPaymentId));
    return rows.map((r) => ({
      ...serializePayment(r),
      tenantId: r.stay.tenant.id,
      tenantName: r.stay.tenant.name,
      receivedByName: names.get(r.receivedBy) ?? null,
      reversed: reversed.has(r.id),
    }));
  }

  /** FR-4.4: one-off charge; discounts are Owner-only. */
  async addCharge(ctx: OrgContext, stayId: string, input: ChargeCreateInput) {
    if (input.kind === 'DISCOUNT' && !can(ctx.role, 'charge.discount')) throw new ApiError('FORBIDDEN_ROLE', 'Only the Owner can give a discount');
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stay = await this.getStay(tx, ctx, stayId);
      const amount = input.kind === 'DISCOUNT' ? -input.amountPaise : input.amountPaise;
      const charge = await tx.charge.create({
        data: {
          orgId: ctx.orgId,
          propertyId: stay.propertyId,
          stayId,
          kind: input.kind,
          dueDate: fromLocalDate(input.dueDate),
          amountPaise: fromPaise(amount),
          note: input.note,
          createdBy: ctx.userId,
        },
      });
      const ledger = await syncAllocations(tx, ctx.orgId, stayId);
      await this.audit.write(tx, ctx, { action: 'charge.create', entity: 'charges', entityId: charge.id, after: { kind: input.kind, amountPaise: amount, note: input.note } });
      return { chargeId: charge.id, balancePaise: ledger.state.balancePaise };
    });
  }

  /** §6.6 / §6.3: reverse a charge with a reason (also how a late fee is waived). Owner only. */
  async reverseCharge(ctx: OrgContext, chargeId: string, input: ReverseInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const original = await tx.charge.findUnique({ where: { id: chargeId }, include: { reversedBy: true } });
      if (!original) throw new ApiError('NOT_FOUND', 'Charge not found');
      assertPropertyAccess(ctx, original.propertyId);
      if (original.reversesChargeId) throw new ApiError('VALIDATION_FAILED', 'A reversal cannot be reversed');
      const remaining = toPaise(original.amountPaise) + original.reversedBy.reduce((s, r) => s + toPaise(r.amountPaise), 0);
      if (remaining === 0) throw new ApiError('ALREADY_REVERSED', 'This charge is already reversed');
      const reversal = await tx.charge.create({
        data: {
          orgId: ctx.orgId,
          propertyId: original.propertyId,
          stayId: original.stayId,
          kind: original.kind,
          periodStart: original.periodStart,
          periodEnd: original.periodEnd,
          dueDate: original.dueDate,
          amountPaise: fromPaise(-remaining),
          reversesChargeId: original.id,
          sourceChargeId: original.sourceChargeId,
          note: input.reason,
          createdBy: ctx.userId,
        },
      });
      const ledger = await syncAllocations(tx, ctx.orgId, original.stayId);
      await this.audit.write(tx, ctx, {
        action: original.kind === 'LATE_FEE' ? 'charge.waiveLateFee' : 'charge.reverse',
        entity: 'charges',
        entityId: original.id,
        before: { amountPaise: toPaise(original.amountPaise), remaining },
        after: { reversalId: reversal.id, reason: input.reason },
      });
      return { reversalId: reversal.id, balancePaise: ledger.state.balancePaise };
    });
  }

  /** FR-6.3: deposit agreed, collected and pending, with the entries. */
  async deposit(ctx: OrgContext, stayId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stay = await this.getStay(tx, ctx, stayId);
      const entries = await tx.depositEntry.findMany({ where: { stayId }, orderBy: { createdAt: 'asc' } });
      const held = depositBalance(entries.map((e) => ({ type: e.type, amountPaise: toPaise(e.amountPaise) })));
      const agreed = toPaise(stay.depositAgreedPaise);
      const collected = entries.filter((e) => e.type === 'COLLECTED').reduce((s, e) => s + toPaise(e.amountPaise), 0);
      return {
        agreedPaise: agreed,
        heldPaise: held,
        pendingPaise: Math.max(0, agreed - collected),
        entries: entries.map((e) => ({ id: e.id, type: e.type, amountPaise: toPaise(e.amountPaise), note: e.note, method: e.method, createdAt: e.createdAt.toISOString() })),
      };
    });
  }

  /** FR-9.2 dues list: every stay with something owed, oldest due date first. */
  async dues(ctx: OrgContext, propertyId?: string) {
    if (propertyId) assertPropertyAccess(ctx, propertyId);
    const today = clockToday();
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stays = await tx.stay.findMany({
        where: { propertyId: propertyId ?? propertyScope(ctx), OR: [{ status: { in: ['ACTIVE', 'NOTICE'] } }, { status: 'CLOSED' }] },
        include: {
          tenant: { select: { id: true, name: true, phone: true, emergencyPhone: true } },
          property: { select: { id: true, name: true } },
          allocations: { where: { endDate: null }, include: { room: { select: { number: true } }, bed: { select: { label: true } } } },
        },
      });
      const reminders = await tx.messageLog.groupBy({
        by: ['stayId'],
        where: { stayId: { in: stays.map((s) => s.id) }, kind: 'RENT_REMINDER' },
        _max: { createdAt: true },
      });
      const lastReminder = new Map(reminders.map((r) => [r.stayId, r._max.createdAt]));
      const rows = [];
      const ledgers = await loadLedgers(tx, stays.map((s) => s.id), today);
      for (const s of stays) {
        const { state } = ledgers.get(s.id)!;
        if (state.duesPaise <= 0) continue;
        const alloc = s.allocations[0];
        rows.push({
          stayId: s.id,
          stayStatus: s.status,
          tenantId: s.tenant.id,
          tenantName: s.tenant.name,
          phone: s.tenant.phone,
          hasGuardian: !!s.tenant.emergencyPhone,
          propertyId: s.property.id,
          propertyName: s.property.name,
          roomNumber: alloc?.room.number ?? null,
          bedLabel: alloc?.bed?.label ?? null,
          duesPaise: state.duesPaise,
          overduePaise: state.overduePaise,
          creditPaise: state.creditPaise,
          oldestDueDate: state.oldestDueDate,
          daysOverdue: state.oldestDueDate && state.oldestDueDate < today ? Math.round((Date.parse(today) - Date.parse(state.oldestDueDate)) / 86_400_000) : 0,
          lastReminderAt: lastReminder.get(s.id)?.toISOString() ?? null,
        });
      }
      return rows.sort((a, b) => (a.oldestDueDate ?? '').localeCompare(b.oldestDueDate ?? '') || b.duesPaise - a.duesPaise);
    });
  }

  /** Public receipt page data (FR-5.4): looked up by the long random token, no login. */
  async publicReceipt(token: string) {
    return this.prisma.asSystem(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { receiptToken: token },
        include: {
          reversedBy: true,
          stay: { include: { tenant: true, property: { include: { org: true } } } },
          allocations: { include: { charge: true } },
        },
      });
      if (!payment) return null;
      const user = await tx.user.findUnique({ where: { id: payment.receivedBy } });
      const { state } = await loadLedger(tx, payment.stayId);
      return {
        pgName: payment.stay.property.name,
        pgAddress: [payment.stay.property.address, payment.stay.property.city].filter(Boolean).join(', '),
        receiptNo: payment.receiptNo,
        tenantName: payment.stay.tenant.name,
        amountPaise: toPaise(payment.amountPaise),
        method: payment.method,
        purpose: payment.purpose,
        reference: payment.reference,
        receivedOn: toISTDate(payment.receivedAt),
        receivedBy: user?.name ?? null,
        cancelled: payment.reversedBy.length > 0,
        paidFor: payment.allocations.map((a) => ({
          kind: a.charge.kind,
          periodStart: toLocalDate(a.charge.periodStart),
          periodEnd: toLocalDate(a.charge.periodEnd),
          amountPaise: toPaise(a.amountPaise),
        })),
        balancePaise: state.balancePaise,
        upiId: payment.stay.property.upiId,
        footer: (payment.stay.property.org.settings as { receiptFooter?: string } | null)?.receiptFooter ?? '',
        formatDate: formatDisplayDate,
      };
    });
  }
}

function nextDay(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
