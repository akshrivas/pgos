import { now, today as clockToday } from '../common/clock';
import { Injectable, Logger } from '@nestjs/common';
import {
  periodsToGenerate,
  planLateFee,
  rentForPeriod,
  resolvePropertySettings,
  lateFeeRuleSchema,
  todayIST,
  dueDateFor,
  maxDate,
  toISTDate,
  type LocalDate,
} from '@pgos/shared';
import { Prisma } from '@prisma/client';
import { fromLocalDate, fromPaise, toLocalDate, toPaise } from '../common/convert';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { loadLedger } from '../tenants/ledger';
import { syncAllocations } from './allocations';

export interface DailyRunResult {
  date: LocalDate;
  staysChecked: number;
  rentCharges: number;
  lateFees: number;
  errors: { stayId: string; message: string }[];
}

/**
 * Jobs (FSD §8): `rent.generate` (FR-4.1) and `latefee.apply` (FR-4.3).
 * Every run is safe to repeat: rent is unique per (stay, period) and the late
 * fee plan returns NONE when nothing changed. Each stay runs in its own
 * transaction so one bad stay never blocks the rest.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');

  constructor(private readonly prisma: PrismaService) {}

  async runDaily(today: LocalDate = clockToday()): Promise<DailyRunResult> {
    const stays = await this.prisma.asSystem((tx) => tx.stay.findMany({ where: { status: { in: ['ACTIVE', 'NOTICE'] } }, select: { id: true } }));
    const result: DailyRunResult = { date: today, staysChecked: stays.length, rentCharges: 0, lateFees: 0, errors: [] };
    for (const { id } of stays) {
      try {
        const r = await this.prisma.asSystem((tx) => this.runStay(tx, id, today), { timeout: 20_000 });
        result.rentCharges += r.rent;
        result.lateFees += r.lateFees;
      } catch (e) {
        this.logger.error(`stay ${id}: ${(e as Error).message}`);
        result.errors.push({ stayId: id, message: (e as Error).message });
      }
    }
    return result;
  }

  private async runStay(tx: Tx, stayId: string, today: LocalDate): Promise<{ rent: number; lateFees: number }> {
    const stay = await tx.stay.findUniqueOrThrow({ where: { id: stayId }, include: { property: true, allocations: { orderBy: { startDate: 'asc' } } } });
    const settings = resolvePropertySettings(stay.property.settings);
    let rent = 0;
    let lateFees = 0;

    // FR-4.1: next RENT charges whose billing date is within 3 days.
    const last = await tx.charge.findFirst({ where: { stayId, kind: 'RENT', reversesChargeId: null }, orderBy: { periodStart: 'desc' } });
    const lastPeriod = last?.periodStart && last.periodEnd ? { start: toLocalDate(last.periodStart), end: toLocalDate(last.periodEnd) } : null;
    const periods = periodsToGenerate(
      { checkInDate: toLocalDate(stay.checkInDate), anchorDay: stay.billingAnchorDay, billUntil: toLocalDate(stay.expectedCheckoutDate) },
      lastPeriod,
      today,
    );
    const segments = stay.allocations.map((a) => ({ start: toLocalDate(a.startDate), end: toLocalDate(a.endDate), rentPaise: toPaise(a.rentPaise) }));
    for (const period of periods) {
      const amount = rentForPeriod(segments, period);
      try {
        const charge = await tx.charge.create({
          data: {
            orgId: stay.orgId,
            propertyId: stay.propertyId,
            stayId,
            kind: 'RENT',
            periodStart: fromLocalDate(period.start),
            periodEnd: fromLocalDate(period.end),
            dueDate: fromLocalDate(dueDateFor(period.start, settings.dueDays)),
            amountPaise: fromPaise(amount),
          },
        });
        await tx.auditLog.create({ data: { orgId: stay.orgId, action: 'rent.generate', entity: 'charges', entityId: charge.id, after: { periodStart: period.start, periodEnd: period.end, amountPaise: amount } } });
        rent++;
      } catch (e) {
        // FR-4.5: another run already created this period.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }

    // FR-4.3 / §6.3: late fees after the grace period.
    const override = lateFeeRuleSchema.safeParse(stay.lateFeeOverride);
    const rule = override.success ? override.data : settings.lateFee;
    if (rule.type !== 'OFF') {
      const { state } = await loadLedger(tx, stayId, today);
      const lateFeeRows = await tx.charge.findMany({ where: { stayId, kind: 'LATE_FEE' } });
      // A rent charge that was already past due when it was entered (an existing tenant added
      // during activation) gets its full grace period from the day it was entered.
      const enteredOn = new Map((await tx.charge.findMany({ where: { stayId, kind: 'RENT' }, select: { id: true, createdAt: true } })).map((r) => [r.id, toISTDate(r.createdAt)]));
      for (const c of state.charges.filter((x) => x.kind === 'RENT' && x.outstandingPaise > 0)) {
        const feesForRent = lateFeeRows.filter((f) => f.sourceChargeId === c.id);
        const originals = feesForRent.filter((f) => !f.reversesChargeId);
        const live = originals.find((o) => !feesForRent.some((r) => r.reversesChargeId === o.id));
        // A reversal not made by this job (note marker) means the Owner waived the fee.
        const waived = feesForRent.some((r) => r.reversesChargeId && r.note !== 'latefee.replace');
        const action = planLateFee({
          rule,
          graceDays: settings.graceDays,
          rentDueDate: maxDate(c.dueDate, enteredOn.get(c.id) ?? c.dueDate),
          rentOutstandingPaise: c.outstandingPaise,
          existing: live ? { chargeId: live.id, amountPaise: toPaise(live.amountPaise) } : null,
          waived,
          today,
        });
        if (action.type === 'NONE') continue;
        if (action.type === 'REPLACE') {
          await tx.charge.create({
            data: {
              orgId: stay.orgId,
              propertyId: stay.propertyId,
              stayId,
              kind: 'LATE_FEE',
              dueDate: live!.dueDate,
              amountPaise: -live!.amountPaise,
              reversesChargeId: live!.id,
              sourceChargeId: c.id,
              note: 'latefee.replace',
            },
          });
        }
        const fee = await tx.charge.create({
          data: {
            orgId: stay.orgId,
            propertyId: stay.propertyId,
            stayId,
            kind: 'LATE_FEE',
            dueDate: fromLocalDate(today),
            amountPaise: fromPaise(action.amountPaise),
            sourceChargeId: c.id,
            note: 'Late fee',
          },
        });
        await tx.auditLog.create({ data: { orgId: stay.orgId, action: 'latefee.apply', entity: 'charges', entityId: fee.id, after: { rentChargeId: c.id, amountPaise: action.amountPaise } } });
        lateFees++;
      }
    }

    if (rent || lateFees) await syncAllocations(tx, stay.orgId, stayId, today);
    return { rent, lateFees };
  }
}
