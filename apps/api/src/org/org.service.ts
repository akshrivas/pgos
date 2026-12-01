import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_TEMPLATES,
  formatINR,
  LANGUAGES,
  TEMPLATE_KINDS,
  resolveOrgSettings,
  TEMPLATE_PLACEHOLDERS,
  unknownPlaceholders,
  type TemplateUpdateInput,
  waMeUrl,
  type InviteCreateInput,
  type OnboardingInput,
  type OrgUpdateInput,
  type RoomBulkCreateInput,
} from '@pgos/shared';
import type { Invite, Organization } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TokenService } from '../auth/token.service';
import { ApiError } from '../common/api-error';
import type { AuthContext, OrgContext } from '../common/auth.context';
import { fromPaise, toPaise } from '../common/convert';
import { PrismaService } from '../prisma/prisma.service';
import { PropertiesService, serializeProperty } from '../properties/properties.service';
import { RoomsService } from '../properties/rooms.service';

export const INVITE_TTL_DAYS = 7;

function serializeOrg(o: Organization) {
  const settings = resolveOrgSettings(o.settings);
  return { id: o.id, name: o.name, plan: o.plan, language: o.language, receiptFooter: settings.receiptFooter };
}

function serializeInvite(i: Invite) {
  return {
    id: i.id,
    phone: i.phone,
    role: i.role,
    propertyIds: i.propertyIds,
    expenseLimitPaise: toPaise(i.expenseLimitPaise),
    status: i.status,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  };
}

@Injectable()
export class OrgService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
    private readonly properties: PropertiesService,
    private readonly rooms: RoomsService,
  ) {}

  /**
   * FR-1.2 / FR-1.3: first login sets name and language, then creates the
   * organisation, the Owner membership and the first property — optionally
   * with its rooms — in one transaction. Returns a new access token scoped to
   * the organisation.
   */
  async onboard(ctx: AuthContext, input: OnboardingInput & { rooms?: RoomBulkCreateInput[] }) {
    const owned = await this.prisma.asSystem((tx) => tx.membership.count({ where: { userId: ctx.userId, role: 'OWNER' } }));
    if (owned > 0) throw new ApiError('ALREADY_ONBOARDED', 'You already own an organisation');

    const orgId = randomUUID();
    const actor = { orgId, userId: ctx.userId, deviceId: ctx.deviceId };
    const result = await this.prisma.withOrg(
      orgId,
      async (tx) => {
        await tx.user.update({ where: { id: ctx.userId }, data: { name: input.name, language: input.language } });
        const org = await tx.organization.create({ data: { id: orgId, name: input.orgName, language: input.language } });
        await tx.membership.create({ data: { orgId, userId: ctx.userId, role: 'OWNER' } });
        await this.audit.write(tx, actor, { action: 'org.create', entity: 'organizations', entityId: orgId, after: org });
        const property = await this.properties.createInTx(tx, actor, input.property);
        let roomsCreated = 0;
        for (const batch of input.rooms ?? []) {
          roomsCreated += (await this.rooms.bulkCreateInTx(tx, actor, property.id, batch)).created;
        }
        return { org, property, roomsCreated };
      },
      { timeout: 30_000 },
    );

    const accessToken = await this.tokens.signAccess(ctx.userId, ctx.sessionId, orgId);
    return {
      accessToken,
      currentOrgId: orgId,
      org: serializeOrg(result.org),
      property: serializeProperty(result.property),
      roomsCreated: result.roomsCreated,
    };
  }

  async get(ctx: OrgContext) {
    const org = await this.prisma.withOrg(ctx.orgId, (tx) => tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } }));
    return serializeOrg(org);
  }

  async update(ctx: OrgContext, input: OrgUpdateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
      const settings = resolveOrgSettings(before.settings);
      if (input.receiptFooter !== undefined) settings.receiptFooter = input.receiptFooter;
      const after = await tx.organization.update({
        where: { id: ctx.orgId },
        data: { name: input.name, language: input.language, settings },
      });
      await this.audit.write(tx, ctx, { action: 'org.update', entity: 'organizations', entityId: ctx.orgId, before, after });
      return serializeOrg(after);
    });
  }

  /** FR-10.5: every template with the Owner's text or the default, and its placeholders. */
  async templates(ctx: OrgContext) {
    const org = await this.prisma.withOrg(ctx.orgId, (tx) => tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } }));
    const overrides = resolveOrgSettings(org.settings).messageTemplates;
    return TEMPLATE_KINDS.map((kind) => ({
      kind,
      placeholders: TEMPLATE_PLACEHOLDERS[kind],
      languages: LANGUAGES.map((language) => {
        const custom = overrides[`${kind}.${language}`];
        return { language, text: custom ?? DEFAULT_TEMPLATES[kind][language], isDefault: custom === undefined, defaultText: DEFAULT_TEMPLATES[kind][language] };
      }),
    }));
  }

  async updateTemplate(ctx: OrgContext, input: TemplateUpdateInput) {
    if (input.text !== null) {
      const unknown = unknownPlaceholders(input.kind, input.text);
      if (unknown.length) throw new ApiError('VALIDATION_FAILED', 'Unknown placeholders', { unknown });
    }
    await this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
      const settings = resolveOrgSettings(before.settings);
      const k = `${input.kind}.${input.language}`;
      const old = settings.messageTemplates[k] ?? null;
      if (input.text === null) delete settings.messageTemplates[k];
      else settings.messageTemplates[k] = input.text;
      await tx.organization.update({ where: { id: ctx.orgId }, data: { settings } });
      await this.audit.write(tx, ctx, { action: 'org.template', entity: 'organizations', entityId: ctx.orgId, before: { [k]: old }, after: { [k]: input.text } });
    });
    return this.templates(ctx);
  }

  async members(ctx: OrgContext) {
    const rows = await this.prisma.withOrg(ctx.orgId, (tx) =>
      tx.membership.findMany({ where: { orgId: ctx.orgId }, include: { user: true }, orderBy: { createdAt: 'asc' } }),
    );
    return rows.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      phone: m.user.phone,
      role: m.role,
      propertyIds: m.propertyIds,
      expenseLimitPaise: toPaise(m.expenseLimitPaise),
      isYou: m.userId === ctx.userId,
    }));
  }

  /** FR-1.4: Owner invites a Manager by phone and picks properties. */
  async invite(ctx: OrgContext, input: InviteCreateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      await this.assertPropertiesInOrg(tx, input.propertyIds);
      const existingUser = await tx.user.findUnique({ where: { phone: input.phone } });
      if (existingUser) {
        const member = await tx.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId: existingUser.id } } });
        if (member) throw new ApiError('INVITE_EXISTS', 'This number is already a member');
      }
      const pending = await tx.invite.findFirst({ where: { orgId: ctx.orgId, phone: input.phone, status: 'PENDING' } });
      if (pending) throw new ApiError('INVITE_EXISTS', 'An invite is already pending for this number');

      const invite = await tx.invite.create({
        data: {
          orgId: ctx.orgId,
          phone: input.phone,
          role: input.role,
          propertyIds: input.role === 'OWNER' ? [] : input.propertyIds,
          expenseLimitPaise: input.expenseLimitPaise === null ? null : fromPaise(input.expenseLimitPaise),
          expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
          createdBy: ctx.userId,
        },
      });
      await this.audit.write(tx, ctx, { action: 'invite.create', entity: 'invites', entityId: invite.id, after: invite });

      const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
      const limit = invite.expenseLimitPaise === null ? '' : ` Expense limit: ${formatINR(Number(invite.expenseLimitPaise))}.`;
      const text = `You have been added to ${org.name} on PG Management OS. Install the app and log in with this number (${invite.phone}).${limit}`;
      return { ...serializeInvite(invite), whatsappUrl: waMeUrl(invite.phone, text) };
    });
  }

  async invites(ctx: OrgContext) {
    const rows = await this.prisma.withOrg(ctx.orgId, (tx) =>
      tx.invite.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    );
    return rows.map(serializeInvite);
  }

  async revokeInvite(ctx: OrgContext, inviteId: string) {
    await this.prisma.withOrg(ctx.orgId, async (tx) => {
      const invite = await tx.invite.findUnique({ where: { id: inviteId } });
      if (!invite) throw new ApiError('NOT_FOUND', 'Invite not found');
      if (invite.status !== 'PENDING') return;
      const after = await tx.invite.update({ where: { id: inviteId }, data: { status: 'REVOKED' } });
      await this.audit.write(tx, ctx, { action: 'invite.revoke', entity: 'invites', entityId: inviteId, before: invite, after });
    });
  }

  async updateMember(ctx: OrgContext, membershipId: string, input: { propertyIds?: string[]; expenseLimitPaise?: number | null }) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.membership.findUnique({ where: { id: membershipId } });
      if (!before) throw new ApiError('NOT_FOUND', 'Member not found');
      if (before.role === 'OWNER') throw new ApiError('MEMBER_IS_OWNER', 'Owners always see every property');
      if (input.propertyIds) await this.assertPropertiesInOrg(tx, input.propertyIds);
      const after = await tx.membership.update({
        where: { id: membershipId },
        data: {
          propertyIds: input.propertyIds,
          expenseLimitPaise:
            input.expenseLimitPaise === undefined ? undefined : input.expenseLimitPaise === null ? null : fromPaise(input.expenseLimitPaise),
        },
      });
      await this.audit.write(tx, ctx, { action: 'member.update', entity: 'memberships', entityId: membershipId, before, after });
      return { id: after.id, propertyIds: after.propertyIds, expenseLimitPaise: toPaise(after.expenseLimitPaise) };
    });
  }

  /** Removing a Manager cuts access at once (membership is checked on every request). */
  async removeMember(ctx: OrgContext, membershipId: string) {
    await this.prisma.withOrg(ctx.orgId, async (tx) => {
      const member = await tx.membership.findUnique({ where: { id: membershipId } });
      if (!member) throw new ApiError('NOT_FOUND', 'Member not found');
      if (member.role === 'OWNER') throw new ApiError('MEMBER_IS_OWNER', 'The Owner cannot be removed');
      await tx.membership.delete({ where: { id: membershipId } });
      await this.audit.write(tx, ctx, { action: 'member.remove', entity: 'memberships', entityId: membershipId, before: member });
    });
  }

  /** FR-1.5: Owner signs out all of a manager's devices. */
  async signOutMember(ctx: OrgContext, membershipId: string) {
    const member = await this.prisma.withOrg(ctx.orgId, (tx) => tx.membership.findUnique({ where: { id: membershipId } }));
    if (!member) throw new ApiError('NOT_FOUND', 'Member not found');
    if (member.role === 'OWNER') throw new ApiError('MEMBER_IS_OWNER', 'Owners manage their own sessions');
    const revoked = await this.tokens.revokeAllForUser(member.userId);
    await this.prisma.withOrg(ctx.orgId, (tx) =>
      this.audit.write(tx, ctx, { action: 'member.signOut', entity: 'memberships', entityId: membershipId, after: { revoked } }),
    );
    return { revokedSessions: revoked };
  }

  private async assertPropertiesInOrg(tx: Parameters<Parameters<PrismaService['withOrg']>[1]>[0], ids: string[]) {
    if (ids.length === 0) return;
    const found = await tx.property.count({ where: { id: { in: ids } } });
    if (found !== new Set(ids).size) throw new ApiError('VALIDATION_FAILED', 'Unknown property');
  }
}
