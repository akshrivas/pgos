import { Inject, Injectable } from '@nestjs/common';
import {
  formatINR,
  referralCodeFrom,
  referralCodeSchema,
  renderTemplate,
  resolveOrgSettings,
  resolvePropertySettings,
  samePhone,
  templateFor,
  waMeUrl,
  type ReferralCreateInput,
  type ReferralDeclineInput,
  type ReferralRewardInput,
} from '@pgos/shared';
import type { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { now, today } from '../common/clock';
import { fromLocalDate, fromPaise, toPaise } from '../common/convert';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { APP_CONFIG, type AppConfig } from '../config';
import { syncAllocations } from '../money/allocations';
import { PrismaService, type Tx } from '../prisma/prisma.service';

const OPEN_STAY = ['ACTIVE', 'NOTICE'] as const;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * "Bring a friend": a tenant's link, enquiries through it, the link to the friend's check-in,
 * and the Owner's reward (a DISCOUNT charge on the referrer's stay, through the normal ledger).
 * Codes and referrals are org data; the website reaches them only through asSystem by code.
 */
@Injectable()
export class ReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private link(code: string): string {
    const base = (this.config.SITE_URL ?? this.config.PUBLIC_BASE_URL).replace(/\/+$/, '');
    return `${base}/r/${code}`;
  }

  private async templates(tx: Tx, orgId: string) {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
    return resolveOrgSettings(org.settings).messageTemplates;
  }

  // ── Owner side ─────────────────────────────────────────────────────────

  /** The tenant's referral link with the WhatsApp text. Repeat calls return the same code. */
  async shareLink(ctx: OrgContext, stayId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stay = await tx.stay.findUnique({ where: { id: stayId }, include: { tenant: true, property: true, referralCode: true } });
      if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
      assertPropertyAccess(ctx, stay.propertyId);
      if (!(OPEN_STAY as readonly string[]).includes(stay.status)) throw new ApiError('STAY_NOT_ACTIVE', 'Only a current tenant can refer friends');
      const reward = resolvePropertySettings(stay.property.settings).referralRewardPaise;
      if (reward <= 0) throw new ApiError('REFERRAL_OFF', 'Set a referral reward for this property first');
      let code = stay.referralCode;
      if (!code) {
        for (let attempt = 0; !code && attempt < 5; attempt++) {
          const candidate = referralCodeFrom(randomBytes(8));
          const taken = await this.prisma.asSystem((sys) => sys.referralCode.findUnique({ where: { code: candidate }, select: { id: true } }));
          if (!taken) {
            code = await tx.referralCode.create({ data: { orgId: ctx.orgId, propertyId: stay.propertyId, stayId: stay.id, code: candidate, createdBy: ctx.userId } });
          }
        }
        if (!code) throw new ApiError('INTERNAL', 'Could not make a referral code');
        await this.audit.write(tx, ctx, { action: 'referral.link', entity: 'referral_codes', entityId: code.id, after: { stayId: stay.id, code: code.code } });
      }
      const url = this.link(code.code);
      const text = renderTemplate(templateFor('REFERRAL_INVITE', stay.tenant.language, await this.templates(tx, ctx.orgId)), {
        name: firstName(stay.tenant.name),
        pg_name: stay.property.name,
        reward: formatINR(reward),
        referral_link: url,
      });
      return { code: code.code, url, rewardPaise: reward, text, whatsappUrl: waMeUrl(stay.tenant.phone, text) };
    });
  }

  /** Referrals per property, newest first, with what the owner still has to decide. */
  async list(ctx: OrgContext, propertyId?: string) {
    if (propertyId) assertPropertyAccess(ctx, propertyId);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const rows = await tx.referral.findMany({
        where: { propertyId: propertyId ?? propertyScope(ctx) },
        include: {
          property: { select: { name: true } },
          referrerStay: { select: { id: true, status: true, tenant: { select: { id: true, name: true, phone: true } } } },
          referredStay: { select: { id: true, checkInDate: true, tenant: { select: { id: true, name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
      });
      return rows.map((r) => ({
        id: r.id,
        propertyId: r.propertyId,
        propertyName: r.property.name,
        status: r.status,
        referrer: { stayId: r.referrerStay.id, tenantId: r.referrerStay.tenant.id, name: r.referrerStay.tenant.name, stayOpen: (OPEN_STAY as readonly string[]).includes(r.referrerStay.status) },
        friend: { name: r.referredStay?.tenant.name ?? r.friendName, phone: r.friendPhone, tenantId: r.referredStay?.tenant.id ?? null, stayId: r.referredStayId },
        source: r.enquiryId ? 'LINK' : 'MANUAL',
        rewardPaise: toPaise(r.rewardPaise),
        rewardChargeId: r.rewardChargeId,
        joinedAt: r.joinedAt?.toISOString() ?? null,
        decidedAt: r.decidedAt?.toISOString() ?? null,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  /** The owner records that a current tenant brought a tenant who has already checked in. */
  async create(ctx: OrgContext, input: ReferralCreateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const [referrer, referred] = await Promise.all([
        tx.stay.findUnique({ where: { id: input.referrerStayId }, include: { tenant: true, property: true } }),
        tx.stay.findUnique({ where: { id: input.referredStayId }, include: { tenant: true, referredBy: true } }),
      ]);
      if (!referrer || !referred) throw new ApiError('NOT_FOUND', 'Stay not found');
      assertPropertyAccess(ctx, referrer.propertyId);
      assertPropertyAccess(ctx, referred.propertyId);
      if (referrer.propertyId !== referred.propertyId) throw new ApiError('VALIDATION_FAILED', 'Both tenants must be in the same PG');
      if (referrer.tenantId === referred.tenantId || samePhone(referrer.tenant.phone, referred.tenant.phone)) throw new ApiError('REFERRAL_SELF', 'A tenant cannot refer themself');
      if (referred.referredBy && referred.referredBy.status !== 'DECLINED') throw new ApiError('REFERRAL_EXISTS', 'This tenant is already marked as referred');
      const reward = resolvePropertySettings(referrer.property.settings).referralRewardPaise;
      if (reward <= 0) throw new ApiError('REFERRAL_OFF', 'Set a referral reward for this property first');
      const data = {
        referrerStayId: referrer.id,
        codeId: null,
        enquiryId: null,
        friendName: referred.tenant.name,
        friendPhone: referred.tenant.phone,
        status: 'JOINED' as const,
        rewardPaise: fromPaise(reward),
        joinedAt: now(),
        decidedBy: null,
        decidedAt: null,
        note: null,
        createdBy: ctx.userId,
      };
      // A declined referral for the same new tenant is replaced (the unique key is the new stay).
      const row = referred.referredBy
        ? await tx.referral.update({ where: { id: referred.referredBy.id }, data })
        : await tx.referral.create({ data: { ...data, orgId: ctx.orgId, propertyId: referrer.propertyId, referredStayId: referred.id } });
      await this.audit.write(tx, ctx, { action: 'referral.create', entity: 'referrals', entityId: row.id, after: { referrerStayId: referrer.id, referredStayId: referred.id, rewardPaise: reward } });
      return { id: row.id, status: row.status, rewardPaise: reward };
    });
  }

  /** Owner: give the reward as a DISCOUNT on the referrer's rent. Once per referral. */
  async reward(ctx: OrgContext, id: string, input: ReferralRewardInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      // Lock the row so two taps cannot both pay.
      await tx.$queryRaw`SELECT id FROM referrals WHERE id = ${id}::uuid FOR UPDATE`;
      const r = await tx.referral.findUnique({
        where: { id },
        include: { property: true, referrerStay: { include: { tenant: true } }, referredStay: { include: { tenant: true } } },
      });
      if (!r) throw new ApiError('NOT_FOUND', 'Referral not found');
      assertPropertyAccess(ctx, r.propertyId);
      if (r.status !== 'JOINED') throw new ApiError('REFERRAL_NOT_PENDING', 'Only a friend who has checked in can be rewarded, once');
      if (!(OPEN_STAY as readonly string[]).includes(r.referrerStay.status)) throw new ApiError('STAY_NOT_ACTIVE', 'The tenant who referred has left; settle it with them directly');
      const amount = input.amountPaise ?? toPaise(r.rewardPaise);
      if (amount <= 0) throw new ApiError('AMOUNT_INVALID', 'Give a reward amount');
      const friend = r.referredStay?.tenant.name ?? r.friendName;
      const charge = await tx.charge.create({
        data: {
          orgId: ctx.orgId,
          propertyId: r.propertyId,
          stayId: r.referrerStayId,
          kind: 'DISCOUNT',
          dueDate: fromLocalDate(today()),
          amountPaise: fromPaise(-amount),
          note: `Referral reward: ${friend}`,
          createdBy: ctx.userId,
        },
      });
      const ledger = await syncAllocations(tx, ctx.orgId, r.referrerStayId);
      await tx.referral.update({ where: { id }, data: { status: 'REWARDED', rewardPaise: fromPaise(amount), rewardChargeId: charge.id, decidedBy: ctx.userId, decidedAt: now() } });
      await this.audit.write(tx, ctx, { action: 'referral.reward', entity: 'referrals', entityId: id, before: { status: r.status }, after: { status: 'REWARDED', amountPaise: amount, chargeId: charge.id } });
      const tenant = r.referrerStay.tenant;
      const text = renderTemplate(templateFor('REFERRAL_REWARD', tenant.language, await this.templates(tx, ctx.orgId)), {
        name: firstName(tenant.name),
        friend_name: firstName(friend),
        reward: formatINR(amount),
        pg_name: r.property.name,
      });
      return { id, status: 'REWARDED' as const, chargeId: charge.id, amountPaise: amount, balancePaise: ledger.state.balancePaise, whatsappUrl: waMeUrl(tenant.phone, text) };
    });
  }

  /** Owner: no reward, with a reason (the friend left at once, not a real referral …). */
  async decline(ctx: OrgContext, id: string, input: ReferralDeclineInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const r = await tx.referral.findUnique({ where: { id } });
      if (!r) throw new ApiError('NOT_FOUND', 'Referral not found');
      assertPropertyAccess(ctx, r.propertyId);
      const done = await tx.referral.updateMany({
        where: { id, status: { in: ['ENQUIRED', 'JOINED'] } },
        data: { status: 'DECLINED', note: input.note, decidedBy: ctx.userId, decidedAt: now() },
      });
      if (done.count === 0) throw new ApiError('REFERRAL_NOT_PENDING', 'This referral is already settled');
      await this.audit.write(tx, ctx, { action: 'referral.decline', entity: 'referrals', entityId: id, before: { status: r.status }, after: { status: 'DECLINED', note: input.note } });
      return { id, status: 'DECLINED' as const };
    });
  }

  // ── Hooks from other modules (same transaction) ───────────────────────

  /**
   * At check-in: if this tenant's phone enquired at this PG through someone's link, mark that
   * referral JOINED (the newest one wins). A back-dated existing tenant is never linked.
   */
  async linkOnCheckIn(tx: Tx, ctx: OrgContext, stay: { id: string; propertyId: string; tenantId: string }, phone: string) {
    const candidates = await tx.referral.findMany({
      where: { propertyId: stay.propertyId, status: 'ENQUIRED', referredStayId: null },
      include: { referrerStay: { select: { tenantId: true, status: true, tenant: { select: { phone: true } } } }, property: { select: { settings: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const match = candidates.find(
      (r) => samePhone(r.friendPhone, phone) && r.referrerStay.tenantId !== stay.tenantId && !samePhone(r.referrerStay.tenant.phone, phone),
    );
    if (!match) return null;
    const reward = resolvePropertySettings(match.property.settings).referralRewardPaise;
    await tx.referral.update({ where: { id: match.id }, data: { status: 'JOINED', referredStayId: stay.id, joinedAt: now(), rewardPaise: fromPaise(reward) } });
    await this.audit.write(tx, ctx, { action: 'referral.joined', entity: 'referrals', entityId: match.id, after: { referredStayId: stay.id, rewardPaise: reward } });
    return match.id;
  }

  // ── Website (by code, no login) ────────────────────────────────────────

  /** What the website needs for /r/<code>: the PG to open and the referrer's first name. */
  async byCode(raw: string) {
    const parsed = referralCodeSchema.safeParse(raw);
    if (!parsed.success) throw new ApiError('NOT_FOUND', 'Referral link not found');
    return this.prisma.asSystem(async (tx) => {
      const c = await tx.referralCode.findUnique({
        where: { code: parsed.data },
        include: {
          stay: { select: { status: true, tenant: { select: { name: true } } } },
          property: { select: { name: true, city: true, status: true, listing: { select: { slug: true, published: true, reviewStatus: true } } } },
        },
      });
      if (!c || c.property.status !== 'ACTIVE') throw new ApiError('NOT_FOUND', 'Referral link not found');
      const l = c.property.listing;
      return {
        code: c.code,
        firstName: firstName(c.stay.tenant.name),
        propertyName: c.property.name,
        city: c.property.city,
        listingSlug: l && l.published && l.reviewStatus === 'APPROVED' ? l.slug : null,
        active: (OPEN_STAY as readonly string[]).includes(c.stay.status),
      };
    });
  }

  /**
   * Called inside the website's enquiry transaction. Records the referral when the code belongs
   * to this PG, the referrer still lives there and is not the person enquiring. Never fails the enquiry.
   */
  async onEnquiry(tx: Prisma.TransactionClient, enquiry: { id: string; orgId: string; propertyId: string; name: string; phone: string }, raw: string | undefined) {
    if (!raw) return;
    const parsed = referralCodeSchema.safeParse(raw);
    if (!parsed.success) return;
    const c = await tx.referralCode.findUnique({ where: { code: parsed.data }, include: { stay: { select: { id: true, status: true, tenant: { select: { phone: true } } } } } });
    if (!c || c.propertyId !== enquiry.propertyId || !(OPEN_STAY as readonly string[]).includes(c.stay.status)) return;
    if (samePhone(c.stay.tenant.phone, enquiry.phone)) return;
    const open = await tx.referral.findFirst({ where: { propertyId: enquiry.propertyId, status: 'ENQUIRED', friendPhone: enquiry.phone } });
    if (open) return;
    await tx.referral.create({
      data: { orgId: enquiry.orgId, propertyId: enquiry.propertyId, referrerStayId: c.stay.id, codeId: c.id, enquiryId: enquiry.id, friendName: enquiry.name, friendPhone: enquiry.phone },
    });
  }
}
