import { Injectable } from '@nestjs/common';
import type { Property } from '@prisma/client';
import {
  propertySettingsSchema,
  resolveOrgSettings,
  resolvePropertySettings,
  suggestReceiptPrefix,
  type PropertyCreateInput,
  type PropertySettings,
  type PropertyUpdateInput,
} from '@pgos/shared';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { PrismaService, type Tx } from '../prisma/prisma.service';

export function serializeProperty(p: Property) {
  return {
    id: p.id,
    name: p.name,
    address: p.address,
    city: p.city,
    genderType: p.genderType,
    upiId: p.upiId,
    upiName: p.upiName,
    receiptPrefix: p.receiptPrefix,
    status: p.status,
    settings: resolvePropertySettings(p.settings),
    createdAt: p.createdAt.toISOString(),
  };
}

type Actor = Pick<OrgContext, 'orgId' | 'userId' | 'deviceId'>;

/** FR-2.1 properties and their FSD §6 rent settings. */
@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Used by POST /properties and by onboarding (FR-1.3), inside the caller's transaction. */
  async createInTx(tx: Tx, actor: Actor, input: PropertyCreateInput): Promise<Property> {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: actor.orgId } });
    const orgDefaults = resolveOrgSettings(org.settings).propertyDefaults;
    const settings: PropertySettings = resolvePropertySettings({ ...orgDefaults, ...(input.settings ?? {}) });
    const property = await tx.property.create({
      data: {
        orgId: actor.orgId,
        name: input.name,
        address: input.address,
        city: input.city,
        genderType: input.genderType,
        upiId: input.upiId ?? null,
        upiName: input.upiName ?? null,
        receiptPrefix: input.receiptPrefix ?? suggestReceiptPrefix(input.name),
        settings,
      },
    });
    await tx.receiptCounter.create({ data: { propertyId: property.id, orgId: actor.orgId } });
    await this.audit.write(tx, actor, { action: 'property.create', entity: 'properties', entityId: property.id, after: property });
    return property;
  }

  async create(ctx: OrgContext, input: PropertyCreateInput) {
    const property = await this.prisma.withOrg(ctx.orgId, (tx) => this.createInTx(tx, ctx, input));
    return serializeProperty(property);
  }

  async list(ctx: OrgContext) {
    const rows = await this.prisma.withOrg(ctx.orgId, (tx) =>
      tx.property.findMany({ where: { id: propertyScope(ctx) }, orderBy: { createdAt: 'asc' } }),
    );
    return rows.map(serializeProperty);
  }

  async get(ctx: OrgContext, id: string) {
    assertPropertyAccess(ctx, id);
    const p = await this.prisma.withOrg(ctx.orgId, (tx) => tx.property.findUnique({ where: { id } }));
    if (!p) throw new ApiError('NOT_FOUND', 'Property not found');
    return serializeProperty(p);
  }

  async update(ctx: OrgContext, id: string, input: PropertyUpdateInput & { status?: 'ACTIVE' | 'INACTIVE' }) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.property.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Property not found');
      if (input.status === 'INACTIVE' && before.status === 'ACTIVE') {
        // FR-2.1: deactivation is blocked while active stays exist.
        const active = await tx.stay.count({ where: { propertyId: id, status: { in: ['ACTIVE', 'NOTICE'] } } });
        if (active > 0) throw new ApiError('PROPERTY_HAS_ACTIVE_STAYS', 'Check out all tenants first', { activeStays: active });
      }
      const after = await tx.property.update({ where: { id }, data: input });
      await this.audit.write(tx, ctx, { action: 'property.update', entity: 'properties', entityId: id, before, after });
      return serializeProperty(after);
    });
  }

  async getSettings(ctx: OrgContext, id: string): Promise<PropertySettings> {
    return (await this.get(ctx, id)).settings;
  }

  /** FSD §6 settings; Owner only. Applies to charges generated from now on. */
  async updateSettings(ctx: OrgContext, id: string, patch: Partial<PropertySettings>): Promise<PropertySettings> {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.property.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Property not found');
      const merged = propertySettingsSchema.parse({ ...resolvePropertySettings(before.settings), ...patch });
      await tx.property.update({ where: { id }, data: { settings: merged } });
      await this.audit.write(tx, ctx, {
        action: 'property.settings',
        entity: 'properties',
        entityId: id,
        before: before.settings,
        after: merged,
      });
      return merged;
    });
  }
}
