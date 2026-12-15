import { now, today as clockToday } from '../common/clock';
import { Injectable } from '@nestjs/common';
import {
  addDays,
  daysInclusive,
  defaultDepositPaise,
  defaultExpectedCheckout,
  planCheckInCharge,
  prorateToRupee,
  resolvePropertySettings,
  todayIST,
  type CheckInInput,
  type LocalDate,
  type NoticeInput,
  type RentChangeInput,
  type TransferInput,
} from '@pgos/shared';
import { Prisma, type Room } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import { runIdempotent, type IdempotencyContext } from '../common/idempotency';
import { ReferralsService } from '../referrals/referrals.service';
import { assertPropertyAccess } from '../common/scope';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { loadLedger } from './ledger';
import { serializeStay } from './tenants.service';

const STAY_INCLUDE = {
  property: { select: { id: true, name: true } },
  allocations: {
    orderBy: { startDate: 'asc' },
    include: { room: { select: { id: true, number: true, billingMode: true } }, bed: { select: { id: true, label: true } } },
  },
} satisfies Prisma.StayInclude;

/** Unique-index violations on stay_allocations mean the bed was taken meanwhile. */
function bedTaken(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    throw new ApiError('BED_NOT_VACANT', 'This bed was just taken');
  }
  throw e;
}

/** FR-3.3, 3.5–3.7: check-in, bed transfer, rent change and notice. */
@Injectable()
export class StaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly referrals: ReferralsService,
  ) {}

  /** Room or bed must exist, be active, match the room's billing mode and have no open allocation. */
  private async assertVacant(tx: Tx, ctx: OrgContext, roomId: string, bedId: string | null): Promise<{ room: Room; rentPaise: number }> {
    const room = await tx.room.findUnique({ where: { id: roomId }, include: { property: true, beds: true } });
    if (!room || room.status !== 'ACTIVE') throw new ApiError('NOT_FOUND', 'Room not found');
    assertPropertyAccess(ctx, room.propertyId);
    if (room.property.status !== 'ACTIVE') throw new ApiError('NOT_FOUND', 'Property is inactive');

    if (room.billingMode === 'ROOM') {
      if (bedId) throw new ApiError('ROOM_BILLING_MISMATCH', 'This room is let as a whole; do not pick a bed');
      const open = await tx.stayAllocation.count({ where: { roomId, endDate: null } });
      if (open > 0) throw new ApiError('BED_NOT_VACANT', 'This room is occupied');
      return { room, rentPaise: toPaise(room.roomRentPaise) ?? 0 };
    }

    if (!bedId) throw new ApiError('ROOM_BILLING_MISMATCH', 'Pick a bed in this room');
    const bed = room.beds.find((b) => b.id === bedId);
    if (!bed) throw new ApiError('NOT_FOUND', 'Bed not found');
    if (bed.status === 'BLOCKED') throw new ApiError('BED_NOT_VACANT', 'This bed is blocked');
    const open = await tx.stayAllocation.count({ where: { endDate: null, OR: [{ bedId }, { roomId, bedId: null }] } });
    if (open > 0) throw new ApiError('BED_NOT_VACANT', 'This bed is occupied');
    return { room, rentPaise: toPaise(bed.bedRentPaise) };
  }

  private async getStay(tx: Tx, ctx: OrgContext, stayId: string) {
    const stay = await tx.stay.findUnique({ where: { id: stayId }, include: STAY_INCLUDE });
    if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
    assertPropertyAccess(ctx, stay.propertyId);
    return stay;
  }

  private async getActiveStay(tx: Tx, ctx: OrgContext, stayId: string) {
    const stay = await this.getStay(tx, ctx, stayId);
    if (stay.status === 'CLOSED') throw new ApiError('STAY_NOT_ACTIVE', 'This stay is closed');
    const open = stay.allocations.find((a) => a.endDate === null);
    if (!open) throw new ApiError('STAY_NOT_ACTIVE', 'This stay has no current bed');
    return { stay, open };
  }

  /**
   * FR-3.3: creates the stay, the allocation and the first rent charge
   * (FR-4.2) in one transaction, at most once per Idempotency-Key.
   */
  async checkIn(ctx: OrgContext, input: CheckInInput, idem: IdempotencyContext, today: LocalDate = clockToday()) {
    if (input.checkInDate > addDays(today, 30)) throw new ApiError('DATE_INVALID', 'Check-in can be at most 30 days ahead');
    return this.prisma
      .withOrg(ctx.orgId, (tx) =>
        runIdempotent(tx, ctx.orgId, idem, async () => {
          const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
          if (!tenant) throw new ApiError('NOT_FOUND', 'Tenant not found');
          const activeStay = await tx.stay.findFirst({ where: { tenantId: tenant.id, status: { in: ['ACTIVE', 'NOTICE'] } } });
          if (activeStay) throw new ApiError('TENANT_HAS_ACTIVE_STAY', 'This tenant is already staying', { stayId: activeStay.id });

          const { room } = await this.assertVacant(tx, ctx, input.roomId, input.bedId);
          const property = await tx.property.findUniqueOrThrow({ where: { id: room.propertyId } });
          const settings = resolvePropertySettings(property.settings);
          const plan = planCheckInCharge(input.checkInDate, today, input.rentPaise, settings);
          const deposit = input.depositAgreedPaise ?? defaultDepositPaise(settings.deposit, input.rentPaise);

          const stay = await tx.stay.create({
            data: {
              orgId: ctx.orgId,
              tenantId: tenant.id,
              propertyId: property.id,
              checkInDate: fromLocalDate(input.checkInDate),
              billingAnchorDay: plan.anchorDay,
              depositAgreedPaise: fromPaise(deposit),
              otherOccupants: input.otherOccupants,
              createdBy: ctx.userId,
            },
          });
          await tx.stayAllocation.create({
            data: {
              orgId: ctx.orgId,
              stayId: stay.id,
              roomId: room.id,
              bedId: input.bedId,
              rentPaise: fromPaise(input.rentPaise),
              startDate: fromLocalDate(input.checkInDate),
            },
          });
          const charge = await tx.charge.create({
            data: {
              orgId: ctx.orgId,
              propertyId: property.id,
              stayId: stay.id,
              kind: 'RENT',
              periodStart: fromLocalDate(plan.start),
              periodEnd: fromLocalDate(plan.end),
              dueDate: fromLocalDate(plan.dueDate),
              amountPaise: fromPaise(plan.amountPaise),
              note: plan.backdated ? 'Billing starts from the current period (existing tenant)' : null,
              createdBy: ctx.userId,
              // Business time of entry: the late-fee grace period never starts before this.
              createdAt: now(),
            },
          });
          // One-time fee at check-in (admission / maintenance), from the property setting unless given.
          // An existing tenant entered during activation (back-dated) paid it long ago, so none by default.
          const checkInFee = input.checkInFeePaise ?? (plan.backdated ? 0 : settings.checkInFeePaise);
          const feeCharge =
            checkInFee > 0
              ? await tx.charge.create({
                  data: {
                    orgId: ctx.orgId,
                    propertyId: property.id,
                    stayId: stay.id,
                    kind: 'EXTRA',
                    dueDate: fromLocalDate(input.checkInDate),
                    amountPaise: fromPaise(checkInFee),
                    note: 'One-time fee at check-in',
                    createdBy: ctx.userId,
                    createdAt: now(),
                  },
                })
              : null;
          // A friend who enquired through a tenant's referral link: mark the referral as joined.
          const referralId = plan.backdated ? null : await this.referrals.linkOnCheckIn(tx, ctx, stay, tenant.phone);
          await this.audit.write(tx, ctx, {
            action: 'stay.checkIn',
            entity: 'stays',
            entityId: stay.id,
            after: { tenantId: tenant.id, roomId: room.id, bedId: input.bedId, rentPaise: input.rentPaise, depositAgreedPaise: deposit, firstChargeId: charge.id, plan, checkInFeePaise: checkInFee, checkInFeeChargeId: feeCharge?.id ?? null },
          });

          const full = await tx.stay.findUniqueOrThrow({ where: { id: stay.id }, include: STAY_INCLUDE });
          return {
            stay: serializeStay(full),
            firstCharge: { id: charge.id, periodStart: plan.start, periodEnd: plan.end, dueDate: plan.dueDate, amountPaise: plan.amountPaise, backdated: plan.backdated },
            checkInFee: feeCharge ? { id: feeCharge.id, amountPaise: checkInFee, dueDate: input.checkInDate } : null,
            referralId,
          };
        }),
      )
      .catch(bedTaken);
  }

  async get(ctx: OrgContext, stayId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => serializeStay(await this.getStay(tx, ctx, stayId)));
  }

  /** GET /stays/:id/ledger: charges, payments and the derived state (FR-3.4). */
  async ledger(ctx: OrgContext, stayId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      await this.getStay(tx, ctx, stayId);
      const { state } = await loadLedger(tx, stayId);
      return state;
    });
  }

  /**
   * FR-3.5: the old allocation ends the day before, a new one starts, and rent
   * from that date uses the new rate. If the date falls inside an already
   * charged period, the difference for the remaining days is added (EXTRA) or
   * given back (partial reversal of the RENT charge) so the ledger stays exact.
   */
  async transfer(ctx: OrgContext, stayId: string, input: TransferInput, today: LocalDate = clockToday()) {
    return this.prisma
      .withOrg(ctx.orgId, async (tx) => {
        const { stay, open } = await this.getActiveStay(tx, ctx, stayId);
        const openStart = toLocalDate(open.startDate);
        if (input.date > today) throw new ApiError('DATE_INVALID', 'A transfer cannot be in the future');
        if (input.date < openStart) throw new ApiError('DATE_INVALID', 'The transfer date is before the current bed started');
        if (input.roomId === open.roomId && input.bedId === open.bedId) throw new ApiError('BED_NOT_VACANT', 'Pick a different bed');

        const { room, rentPaise: defaultRent } = await this.assertVacant(tx, ctx, input.roomId, input.bedId);
        if (room.propertyId !== stay.propertyId) throw new ApiError('VALIDATION_FAILED', 'Transfers stay within the same property');
        const newRent = input.rentPaise ?? defaultRent;
        const oldRent = toPaise(open.rentPaise);

        if (input.date === openStart) {
          // Same-day correction: replace the bed on the current allocation.
          await tx.stayAllocation.delete({ where: { id: open.id } });
        } else {
          await tx.stayAllocation.update({ where: { id: open.id }, data: { endDate: fromLocalDate(addDays(input.date, -1)) } });
        }
        const created = await tx.stayAllocation.create({
          data: { orgId: ctx.orgId, stayId, roomId: room.id, bedId: input.bedId, rentPaise: fromPaise(newRent), startDate: fromLocalDate(input.date) },
        });

        const adjustment = await this.adjustCurrentPeriod(tx, ctx, stay.id, stay.propertyId, input.date, newRent - oldRent, 'Rent adjustment for bed transfer');
        await this.audit.write(tx, ctx, {
          action: 'stay.transfer',
          entity: 'stays',
          entityId: stayId,
          before: { allocationId: open.id, roomId: open.roomId, bedId: open.bedId, rentPaise: oldRent },
          after: { allocationId: created.id, roomId: room.id, bedId: input.bedId, rentPaise: newRent, date: input.date, adjustment },
        });
        return { stay: serializeStay(await this.getStay(tx, ctx, stayId)), adjustment };
      })
      .catch(bedTaken);
  }

  /** Charge or refund the rent difference for the rest of an already-charged period. */
  private async adjustCurrentPeriod(tx: Tx, ctx: OrgContext, stayId: string, propertyId: string, date: LocalDate, rentDelta: number, note: string) {
    if (rentDelta === 0) return null;
    const charge = await tx.charge.findFirst({
      where: { stayId, kind: 'RENT', reversesChargeId: null, periodStart: { lte: fromLocalDate(date) }, periodEnd: { gte: fromLocalDate(date) } },
    });
    if (!charge || !charge.periodStart || !charge.periodEnd) return null;
    const start = toLocalDate(charge.periodStart);
    const end = toLocalDate(charge.periodEnd);
    const amount = prorateToRupee(rentDelta, daysInclusive(date, end), daysInclusive(start, end));
    if (amount === 0) return null;
    if (amount > 0) {
      const extra = await tx.charge.create({
        data: { orgId: ctx.orgId, propertyId, stayId, kind: 'EXTRA', dueDate: fromLocalDate(date), amountPaise: fromPaise(amount), note, createdBy: ctx.userId },
      });
      return { type: 'EXTRA' as const, chargeId: extra.id, amountPaise: amount };
    }
    const reversal = await tx.charge.create({
      data: {
        orgId: ctx.orgId,
        propertyId,
        stayId,
        kind: 'RENT',
        periodStart: charge.periodStart,
        periodEnd: charge.periodEnd,
        dueDate: charge.dueDate,
        amountPaise: fromPaise(Math.max(amount, -toPaise(charge.amountPaise))),
        reversesChargeId: charge.id,
        note,
        createdBy: ctx.userId,
      },
    });
    return { type: 'REVERSAL' as const, chargeId: reversal.id, amountPaise: amount };
  }

  /** FR-3.6: new rent from the effective date; charges already created are not changed. */
  async rentChange(ctx: OrgContext, stayId: string, input: RentChangeInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const { open } = await this.getActiveStay(tx, ctx, stayId);
      if (input.effectiveDate <= toLocalDate(open.startDate)) {
        throw new ApiError('DATE_INVALID', 'The new rent must start after the current rent started');
      }
      const oldRent = toPaise(open.rentPaise);
      await tx.stayAllocation.update({ where: { id: open.id }, data: { endDate: fromLocalDate(addDays(input.effectiveDate, -1)) } });
      const created = await tx.stayAllocation.create({
        data: {
          orgId: ctx.orgId,
          stayId,
          roomId: open.roomId,
          bedId: open.bedId,
          rentPaise: fromPaise(input.rentPaise),
          startDate: fromLocalDate(input.effectiveDate),
        },
      });
      await this.audit.write(tx, ctx, {
        action: 'stay.rentChange',
        entity: 'stays',
        entityId: stayId,
        before: { allocationId: open.id, rentPaise: oldRent },
        after: { allocationId: created.id, rentPaise: input.rentPaise, effectiveDate: input.effectiveDate },
      });
      return serializeStay(await this.getStay(tx, ctx, stayId));
    });
  }

  /** FR-3.7: the bed shows Notice and is offered on the vacant-bed share list. */
  async notice(ctx: OrgContext, stayId: string, input: NoticeInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const { stay } = await this.getActiveStay(tx, ctx, stayId);
      if (input.noticeDate < toLocalDate(stay.checkInDate)) throw new ApiError('DATE_INVALID', 'Notice is before check-in');
      const property = await tx.property.findUniqueOrThrow({ where: { id: stay.propertyId } });
      const expected = input.expectedCheckoutDate ?? defaultExpectedCheckout(input.noticeDate, resolvePropertySettings(property.settings).noticeDays);
      await tx.stay.update({
        where: { id: stayId },
        data: { status: 'NOTICE', noticeDate: fromLocalDate(input.noticeDate), expectedCheckoutDate: fromLocalDate(expected) },
      });
      await this.audit.write(tx, ctx, {
        action: 'stay.notice',
        entity: 'stays',
        entityId: stayId,
        before: { status: stay.status, noticeDate: toLocalDate(stay.noticeDate), expectedCheckoutDate: toLocalDate(stay.expectedCheckoutDate) },
        after: { status: 'NOTICE', noticeDate: input.noticeDate, expectedCheckoutDate: expected },
      });
      return serializeStay(await this.getStay(tx, ctx, stayId));
    });
  }

  /** Withdraw notice: back to ACTIVE. */
  async withdrawNotice(ctx: OrgContext, stayId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const { stay } = await this.getActiveStay(tx, ctx, stayId);
      if (stay.status !== 'NOTICE') return serializeStay(stay);
      await tx.stay.update({ where: { id: stayId }, data: { status: 'ACTIVE', noticeDate: null, expectedCheckoutDate: null } });
      await this.audit.write(tx, ctx, {
        action: 'stay.noticeWithdraw',
        entity: 'stays',
        entityId: stayId,
        before: { status: 'NOTICE', noticeDate: toLocalDate(stay.noticeDate), expectedCheckoutDate: toLocalDate(stay.expectedCheckoutDate) },
        after: { status: 'ACTIVE' },
      });
      return serializeStay(await this.getStay(tx, ctx, stayId));
    });
  }
}
