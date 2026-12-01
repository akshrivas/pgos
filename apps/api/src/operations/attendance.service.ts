import { Injectable } from '@nestjs/common';
import type { AttendanceQuery, AttendanceSaveInput, AttendanceStatus, LocalDate } from '@pgos/shared';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { today as clockToday } from '../common/clock';
import { fromLocalDate } from '../common/convert';
import { assertPropertyAccess } from '../common/scope';
import { PrismaService, type Tx } from '../prisma/prisma.service';

/**
 * Roll call (attendance): one mark per stay per day for everyone staying in the
 * property that day. Marks are working records, not money: a later save for the
 * same day replaces them, and each save is written to the audit log.
 */
@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(ctx: OrgContext, q: AttendanceQuery) {
    assertPropertyAccess(ctx, q.propertyId);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const residents = await this.residents(tx, q.propertyId, q.date);
      const marks = await tx.attendanceMark.findMany({ where: { propertyId: q.propertyId, date: fromLocalDate(q.date) } });
      const byStay = new Map(marks.map((m) => [m.stayId, m]));
      const rows = residents.map((r) => {
        const m = byStay.get(r.stayId);
        return { ...r, status: (m?.status ?? null) as AttendanceStatus | null, markedAt: m?.markedAt.toISOString() ?? null };
      });
      const count = (s: AttendanceStatus) => rows.filter((r) => r.status === s).length;
      return {
        date: q.date,
        marked: marks.length > 0,
        counts: { total: rows.length, present: count('PRESENT'), absent: count('ABSENT'), leave: count('LEAVE'), unmarked: rows.filter((r) => !r.status).length },
        rows,
      };
    });
  }

  async save(ctx: OrgContext, input: AttendanceSaveInput, today: LocalDate = clockToday()) {
    assertPropertyAccess(ctx, input.propertyId);
    if (input.date > today) throw new ApiError('DATE_INVALID', 'Attendance cannot be marked for a future date');
    const stayIds = input.marks.map((m) => m.stayId);
    if (new Set(stayIds).size !== stayIds.length) throw new ApiError('VALIDATION_FAILED', 'A tenant appears twice');
    await this.prisma.withOrg(ctx.orgId, async (tx) => {
      const residents = new Set((await this.residents(tx, input.propertyId, input.date)).map((r) => r.stayId));
      const outside = stayIds.filter((id) => !residents.has(id));
      if (outside.length) throw new ApiError('VALIDATION_FAILED', 'Some tenants were not staying here on that date', { stayIds: outside });
      const date = fromLocalDate(input.date);
      for (const m of input.marks) {
        await tx.attendanceMark.upsert({
          where: { stayId_date: { stayId: m.stayId, date } },
          create: { orgId: ctx.orgId, propertyId: input.propertyId, stayId: m.stayId, date, status: m.status, markedBy: ctx.userId },
          update: { status: m.status, markedBy: ctx.userId, markedAt: new Date() },
        });
      }
      const count = (s: AttendanceStatus) => input.marks.filter((m) => m.status === s).length;
      await this.audit.write(tx, ctx, {
        action: 'attendance.mark',
        entity: 'attendance_marks',
        entityId: input.propertyId,
        after: { date: input.date, present: count('PRESENT'), absent: count('ABSENT'), leave: count('LEAVE'), absentStayIds: input.marks.filter((m) => m.status === 'ABSENT').map((m) => m.stayId) },
      });
    });
    return this.get(ctx, { propertyId: input.propertyId, date: input.date });
  }

  /** Everyone staying in the property on that date (checked in on or before it, not yet checked out before it), with their bed that day. */
  private async residents(tx: Tx, propertyId: string, date: LocalDate) {
    const day = fromLocalDate(date);
    const allocations = await tx.stayAllocation.findMany({
      where: {
        startDate: { lte: day },
        OR: [{ endDate: null }, { endDate: { gte: day } }],
        stay: { propertyId, checkInDate: { lte: day }, OR: [{ checkOutDate: null }, { checkOutDate: { gte: day } }] },
      },
      include: {
        room: { select: { number: true } },
        bed: { select: { label: true } },
        stay: { select: { id: true, tenant: { select: { id: true, name: true, emergencyPhone: true } } } },
      },
    });
    const seen = new Set<string>();
    const rows = [];
    for (const a of allocations) {
      if (seen.has(a.stayId)) continue; // a same-day transfer leaves two allocations; one row per stay
      seen.add(a.stayId);
      rows.push({
        stayId: a.stayId,
        tenantId: a.stay.tenant.id,
        tenantName: a.stay.tenant.name,
        hasGuardian: !!a.stay.tenant.emergencyPhone,
        roomNumber: a.room.number,
        bedLabel: a.bed?.label ?? null,
      });
    }
    return rows.sort((x, y) => x.roomNumber.localeCompare(y.roomNumber, 'en', { numeric: true }) || (x.bedLabel ?? '').localeCompare(y.bedLabel ?? '') || x.tenantName.localeCompare(y.tenantName));
  }
}
