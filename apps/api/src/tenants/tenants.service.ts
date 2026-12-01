import { now, today as clockToday } from '../common/clock';
import { Injectable } from '@nestjs/common';
import {
  depositBalance,
  ID_CONSENT_TEXT,
  idLast4,
  maskIdNumber,
  normalizeIdNumber,
  tenantStatus,
  toISTDate,
  type TenantCreateInput,
  type TenantListQuery,
  type TenantUpdateInput,
} from '@pgos/shared';
import type { Prisma, Tenant } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { toLocalDate, toPaise } from '../common/convert';
import { IdCryptoService } from '../common/id-crypto.service';
import { assertPropertyAccess } from '../common/scope';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { balancesByStay, loadLedger } from './ledger';

const STAY_INCLUDE = {
  property: { select: { id: true, name: true } },
  allocations: {
    orderBy: { startDate: 'asc' },
    include: { room: { select: { id: true, number: true, billingMode: true } }, bed: { select: { id: true, label: true } } },
  },
} satisfies Prisma.StayInclude;

type StayWithAllocations = Prisma.StayGetPayload<{ include: typeof STAY_INCLUDE }>;

/** The allocation that holds the bed now (open-ended), else the latest one. */
export function currentAllocation(stay: StayWithAllocations) {
  return stay.allocations.find((a) => a.endDate === null) ?? stay.allocations[stay.allocations.length - 1] ?? null;
}

export function serializeStay(stay: StayWithAllocations) {
  const alloc = currentAllocation(stay);
  return {
    id: stay.id,
    status: stay.status,
    property: stay.property,
    checkInDate: toLocalDate(stay.checkInDate),
    noticeDate: toLocalDate(stay.noticeDate),
    expectedCheckoutDate: toLocalDate(stay.expectedCheckoutDate),
    checkOutDate: toLocalDate(stay.checkOutDate),
    billingAnchorDay: stay.billingAnchorDay,
    depositAgreedPaise: toPaise(stay.depositAgreedPaise),
    otherOccupants: stay.otherOccupants,
    rentPaise: alloc ? toPaise(alloc.rentPaise) : null,
    room: alloc ? { id: alloc.room.id, number: alloc.room.number, billingMode: alloc.room.billingMode } : null,
    bed: alloc?.bed ? { id: alloc.bed.id, label: alloc.bed.label } : null,
    allocations: stay.allocations.map((a) => ({
      id: a.id,
      roomNumber: a.room.number,
      bedLabel: a.bed?.label ?? null,
      rentPaise: toPaise(a.rentPaise),
      startDate: toLocalDate(a.startDate),
      endDate: toLocalDate(a.endDate),
    })),
  };
}

/** FR-3.1–3.4, FR-3.9: tenant records, ID details, profile and search. */
@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idCrypto: IdCryptoService,
  ) {}

  private serializeTenant(t: Tenant) {
    return {
      id: t.id,
      name: t.name,
      phone: t.phone,
      altPhone: t.altPhone,
      gender: t.gender,
      occupation: t.occupation,
      homeAddress: t.homeAddress,
      emergencyName: t.emergencyName,
      emergencyPhone: t.emergencyPhone,
      language: t.language,
      notes: t.notes,
      // FR-3.2: screens show the last 4 digits; the full number needs GET /tenants/:id/id-number.
      idType: t.idType,
      idMasked: t.idLast4 ? maskIdNumber(t.idLast4) : null,
      hasIdDetails: !!t.idNumberEnc,
      consentAt: t.consentAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
    };
  }

  private idData(input: TenantCreateInput['id'], now: Date) {
    if (!input) return {};
    const normalized = normalizeIdNumber(input.number);
    return {
      idType: input.type,
      idNumberEnc: this.idCrypto.encrypt(normalized),
      idLast4: idLast4(normalized),
      consentAt: now,
      consentText: ID_CONSENT_TEXT,
    };
  }

  /** FR-3.1: a phone already on file for this organisation is offered for reuse. */
  async lookupByPhone(ctx: OrgContext, phone: string) {
    const tenant = await this.prisma.withOrg(ctx.orgId, (tx) => tx.tenant.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } }));
    return { tenant: tenant ? this.serializeTenant(tenant) : null };
  }

  async create(ctx: OrgContext, input: TenantCreateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const existing = await tx.tenant.findFirst({ where: { phone: input.phone } });
      if (existing) throw new ApiError('TENANT_EXISTS', 'A tenant with this phone already exists', { tenantId: existing.id, name: existing.name });
      const { id, ...fields } = input;
      const tenant = await tx.tenant.create({ data: { orgId: ctx.orgId, ...fields, ...this.idData(id, now()) } });
      await this.audit.write(tx, ctx, { action: 'tenant.create', entity: 'tenants', entityId: tenant.id, after: { ...this.serializeTenant(tenant) } });
      return this.serializeTenant(tenant);
    });
  }

  async update(ctx: OrgContext, tenantId: string, input: TenantUpdateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await this.findAccessible(tx, ctx, tenantId);
      if (input.phone && input.phone !== before.phone) {
        const clash = await tx.tenant.findFirst({ where: { phone: input.phone, id: { not: tenantId } } });
        if (clash) throw new ApiError('TENANT_EXISTS', 'Another tenant has this phone', { tenantId: clash.id, name: clash.name });
      }
      const { id, ...fields } = input;
      const after = await tx.tenant.update({ where: { id: tenantId }, data: { ...fields, ...this.idData(id, now()) } });
      await this.audit.write(tx, ctx, {
        action: 'tenant.update',
        entity: 'tenants',
        entityId: tenantId,
        before: this.serializeTenant(before),
        after: this.serializeTenant(after),
      });
      return this.serializeTenant(after);
    });
  }

  /** FR-3.2 / §2: full ID number, Owner only; every view is audited. */
  async revealIdNumber(ctx: OrgContext, tenantId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const tenant = await this.findAccessible(tx, ctx, tenantId);
      if (!tenant.idNumberEnc) throw new ApiError('NOT_FOUND', 'No ID details saved');
      await this.audit.write(tx, ctx, { action: 'tenant.viewId', entity: 'tenants', entityId: tenantId });
      return { idType: tenant.idType, idNumber: this.idCrypto.decrypt(tenant.idNumberEnc) };
    });
  }

  /** FR-3.9: search by name, phone or room; filter Active, Notice, Past. */
  async list(ctx: OrgContext, query: TenantListQuery) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const tenants = await tx.tenant.findMany({
        orderBy: { name: 'asc' },
        take: 1000,
        include: { stays: { orderBy: { checkInDate: 'desc' }, take: 1, include: STAY_INCLUDE } },
      });
      const balances = await balancesByStay(
        tx,
        tenants.flatMap((t) => (t.stays[0] && t.stays[0].status !== 'CLOSED' ? [t.stays[0].id] : [])),
      );

      const q = query.q?.toLowerCase().replace(/\s+/g, ' ');
      const digits = query.q?.replace(/\D/g, '');
      const rows = tenants.flatMap((t) => {
        const stay = t.stays[0] ?? null;
        // Managers see tenants of their properties, plus tenants not yet checked in.
        if (ctx.role !== 'OWNER' && stay && !ctx.propertyIds.includes(stay.propertyId)) return [];
        if (query.propertyId && stay?.propertyId !== query.propertyId) return [];
        const status = tenantStatus(stay);
        if (query.status !== 'ALL' && status !== query.status) return [];
        const alloc = stay ? currentAllocation(stay) : null;
        if (q) {
          const hit =
            t.name.toLowerCase().includes(q) ||
            (!!digits && digits.length >= 3 && t.phone.includes(digits)) ||
            (!!alloc && alloc.room.number.toLowerCase() === q);
          if (!hit) return [];
        }
        return [
          {
            id: t.id,
            name: t.name,
            phone: t.phone,
            status,
            stayId: stay?.id ?? null,
            propertyName: stay?.property.name ?? null,
            roomNumber: alloc?.room.number ?? null,
            bedLabel: alloc?.bed?.label ?? null,
            rentPaise: alloc ? toPaise(alloc.rentPaise) : null,
            balancePaise: stay && stay.status !== 'CLOSED' ? (balances.get(stay.id) ?? 0) : null,
            expectedCheckoutDate: stay ? toLocalDate(stay.expectedCheckoutDate) : null,
          },
        ];
      });
      return rows;
    });
  }

  /** FR-3.4: contact, current bed, rent, balance, deposit, ledger and stay history. */
  async profile(ctx: OrgContext, tenantId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const tenant = await this.findAccessible(tx, ctx, tenantId);
      const stays = await tx.stay.findMany({ where: { tenantId }, orderBy: { checkInDate: 'desc' }, include: STAY_INCLUDE });
      const current = stays.find((s) => s.status !== 'CLOSED') ?? null;

      let currentStay = null;
      if (current) {
        const { state, charges, payments } = await loadLedger(tx, current.id);
        const deposits = await tx.depositEntry.findMany({ where: { stayId: current.id } });
        const lastReminder = await tx.messageLog.findFirst({
          where: { stayId: current.id, kind: 'RENT_REMINDER' },
          orderBy: { createdAt: 'desc' },
        });
        const chargeState = new Map(state.charges.map((c) => [c.id, c]));
        currentStay = {
          ...serializeStay(current),
          balancePaise: state.balancePaise,
          duesPaise: state.duesPaise,
          creditPaise: state.creditPaise,
          overduePaise: state.overduePaise,
          depositHeldPaise: depositBalance(deposits.map((d) => ({ type: d.type, amountPaise: toPaise(d.amountPaise) }))),
          lastReminderAt: lastReminder?.createdAt.toISOString() ?? null,
          ledger: [
            ...charges.map((c) => ({
              type: 'CHARGE' as const,
              id: c.id,
              kind: c.kind,
              date: toLocalDate(c.dueDate),
              periodStart: toLocalDate(c.periodStart),
              periodEnd: toLocalDate(c.periodEnd),
              amountPaise: toPaise(c.amountPaise),
              note: c.note,
              reversesId: c.reversesChargeId,
              status: chargeState.get(c.id)?.status ?? null,
            })),
            ...payments.map((p) => ({
              type: 'PAYMENT' as const,
              id: p.id,
              kind: p.purpose,
              date: toISTDate(p.receivedAt),
              amountPaise: toPaise(p.amountPaise),
              method: p.method,
              receiptNo: p.receiptNo,
              reversesId: p.reversesPaymentId,
            })),
          ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
        };
      }

      return {
        tenant: this.serializeTenant(tenant),
        status: tenantStatus(stays[0] ?? null),
        currentStay,
        history: stays.filter((s) => s.status === 'CLOSED').map(serializeStay),
      };
    });
  }

  /** Tenants are org-wide; a Manager may open one only if it has no stay or its latest stay is in their properties. */
  private async findAccessible(tx: Tx, ctx: OrgContext, tenantId: string): Promise<Tenant> {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new ApiError('NOT_FOUND', 'Tenant not found');
    if (ctx.role !== 'OWNER') {
      const latest = await tx.stay.findFirst({ where: { tenantId }, orderBy: { checkInDate: 'desc' } });
      if (latest) assertPropertyAccess(ctx, latest.propertyId);
    }
    return tenant;
  }
}
