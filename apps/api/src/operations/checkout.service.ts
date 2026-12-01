import { now, today as clockToday } from '../common/clock';
import { Injectable } from '@nestjs/common';
import {
  depositBalance,
  formatINR,
  planSettlement,
  rentReversalsAtCheckout,
  renderTemplate,
  resolveOrgSettings,
  resolvePropertySettings,
  shortNoticeDeduction,
  templateFor,
  todayIST,
  waMeUrl,
  type CheckoutInput,
  type Deduction,
  type LocalDate,
} from '@pgos/shared';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import { runIdempotent, type IdempotencyContext } from '../common/idempotency';
import { assertPropertyAccess } from '../common/scope';
import { syncAllocations } from '../money/allocations';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { loadLedger } from '../tenants/ledger';

const DEDUCTION_LABEL: Record<Deduction['kind'], string> = { DAMAGE: 'Damage', SHORT_NOTICE: 'Short notice', OTHER: 'Deduction' };

/**
 * FR-3.8 / §6.4–6.5 check-out and deposit settlement:
 *   Refund = Deposit held − Pending dues − Damages − Short-notice − Other deductions
 * Each deduction becomes an EXTRA charge; the deposit pays what is owed via a
 * DEPOSIT_ADJUST payment and a DEDUCTED entry; a positive refund is a
 * REFUNDED entry; a negative result stays on the tenant as dues.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async load(tx: Tx, ctx: OrgContext, stayId: string) {
    const stay = await tx.stay.findUnique({ where: { id: stayId }, include: { tenant: true, property: true, allocations: true, depositEntries: true } });
    if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
    assertPropertyAccess(ctx, stay.propertyId);
    if (stay.status === 'CLOSED') throw new ApiError('STAY_NOT_ACTIVE', 'This stay is already closed');
    return stay;
  }

  private async compute(tx: Tx, stay: Awaited<ReturnType<CheckoutService['load']>>, checkoutDate: LocalDate, deductions: Deduction[] | null) {
    if (checkoutDate < toLocalDate(stay.checkInDate)) throw new ApiError('DATE_INVALID', 'Check-out is before check-in');
    const settings = resolvePropertySettings(stay.property.settings);
    const { state, charges } = await loadLedger(tx, stay.id);
    const reversedBy = new Map<string, number>();
    for (const c of charges) if (c.reversesChargeId) reversedBy.set(c.reversesChargeId, (reversedBy.get(c.reversesChargeId) ?? 0) + toPaise(c.amountPaise));
    const rentCharges = charges
      .filter((c) => c.kind === 'RENT' && !c.reversesChargeId && c.periodStart && c.periodEnd)
      .map((c) => ({ chargeId: c.id, periodStart: toLocalDate(c.periodStart!), periodEnd: toLocalDate(c.periodEnd!), netPaise: toPaise(c.amountPaise) + (reversedBy.get(c.id) ?? 0) }));
    const rentReversals = rentReversalsAtCheckout(rentCharges, checkoutDate, settings.leavingMidPeriod);
    const open = stay.allocations.find((a) => a.endDate === null) ?? stay.allocations[stay.allocations.length - 1];
    const monthlyRent = open ? toPaise(open.rentPaise) : 0;
    const shortNotice = shortNoticeDeduction(toLocalDate(stay.noticeDate), checkoutDate, monthlyRent, settings);
    const proposed: Deduction[] =
      deductions ?? (shortNotice.amountPaise > 0 ? [{ kind: 'SHORT_NOTICE', note: `Short notice: ${shortNotice.days} days`, amountPaise: shortNotice.amountPaise }] : []);
    const held = depositBalance(stay.depositEntries.map((e) => ({ type: e.type, amountPaise: toPaise(e.amountPaise) })));
    const plan = planSettlement({ depositHeldPaise: held, balancePaise: state.balancePaise, rentReversals, deductions: proposed });
    return { plan, shortNotice, settings, noticeDate: toLocalDate(stay.noticeDate), expectedCheckoutDate: toLocalDate(stay.expectedCheckoutDate) };
  }

  /** GET /stays/:id/settlement-preview: what the check-out screen shows; deductions are proposals the Owner can edit. */
  async preview(ctx: OrgContext, stayId: string, checkoutDate: LocalDate) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stay = await this.load(tx, ctx, stayId);
      const { plan, shortNotice, noticeDate, expectedCheckoutDate } = await this.compute(tx, stay, checkoutDate, null);
      return { checkoutDate, noticeDate, expectedCheckoutDate, shortNoticeDays: shortNotice.days, ...plan };
    });
  }

  /** POST /stays/:id/checkout (Owner approves the refund, §2). */
  async checkout(ctx: OrgContext, stayId: string, input: CheckoutInput, idem: IdempotencyContext) {
    if (input.checkoutDate > clockToday()) throw new ApiError('DATE_INVALID', 'Check-out cannot be in the future');
    return this.prisma.withOrg(ctx.orgId, (tx) =>
      runIdempotent(tx, ctx.orgId, idem, async () => {
        const stay = await this.load(tx, ctx, stayId);
        const { plan } = await this.compute(tx, stay, input.checkoutDate, input.deductions);
        const base = { orgId: ctx.orgId, propertyId: stay.propertyId, stayId, createdBy: ctx.userId };

        for (const r of plan.rentReversals) {
          const original = await tx.charge.findUniqueOrThrow({ where: { id: r.chargeId } });
          await tx.charge.create({
            data: {
              ...base,
              kind: 'RENT',
              periodStart: original.periodStart,
              periodEnd: original.periodEnd,
              dueDate: original.dueDate,
              amountPaise: fromPaise(-r.amountPaise),
              reversesChargeId: original.id,
              note: r.reason === 'NOT_STAYED' ? 'Not stayed: left before this period' : 'Unused days at check-out',
            },
          });
        }
        for (const d of plan.deductions) {
          await tx.charge.create({
            data: { ...base, kind: 'EXTRA', dueDate: fromLocalDate(input.checkoutDate), amountPaise: fromPaise(d.amountPaise), note: `${DEDUCTION_LABEL[d.kind]}: ${d.note}` },
          });
        }
        if (plan.depositAdjustPaise > 0) {
          const adjust = await tx.payment.create({
            data: {
              orgId: ctx.orgId,
              propertyId: stay.propertyId,
              stayId,
              amountPaise: fromPaise(plan.depositAdjustPaise),
              method: 'DEPOSIT_ADJUST',
              purpose: 'DUES',
              receivedAt: now(),
              receivedBy: ctx.userId,
              clientUuid: crypto.randomUUID(),
            },
          });
          await tx.depositEntry.create({
            data: { orgId: ctx.orgId, stayId, type: 'DEDUCTED', amountPaise: fromPaise(plan.depositAdjustPaise), paymentId: adjust.id, note: 'Settled against dues at check-out', createdBy: ctx.userId },
          });
        }
        if (plan.depositRefundPaise > 0) {
          await tx.depositEntry.create({
            data: { orgId: ctx.orgId, stayId, type: 'REFUNDED', amountPaise: fromPaise(plan.depositRefundPaise), method: input.refundMethod, note: 'Refunded at check-out', createdBy: ctx.userId },
          });
        }

        await tx.stayAllocation.updateMany({ where: { stayId, endDate: null }, data: { endDate: fromLocalDate(input.checkoutDate) } });
        await tx.stay.update({ where: { id: stayId }, data: { status: 'CLOSED', checkOutDate: fromLocalDate(input.checkoutDate) } });
        const ledger = await syncAllocations(tx, ctx.orgId, stayId);
        await this.audit.write(tx, ctx, { action: 'stay.checkout', entity: 'stays', entityId: stayId, before: { status: stay.status }, after: { checkoutDate: input.checkoutDate, plan } });

        const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
        const text = renderTemplate(templateFor('SETTLEMENT', stay.tenant.language, resolveOrgSettings(org.settings).messageTemplates), {
          name: stay.tenant.name.split(' ')[0] ?? stay.tenant.name,
          deposit: formatINR(plan.depositHeldPaise),
          deductions: formatINR(plan.depositAdjustPaise),
          refund: formatINR(plan.depositRefundPaise),
          pg_name: stay.property.name,
        });
        return { ...plan, balanceAfterPaise: ledger.state.balancePaise, whatsapp: { text, url: waMeUrl(stay.tenant.phone, text) } };
      }),
    );
  }
}
