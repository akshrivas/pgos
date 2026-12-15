import { Inject, Injectable } from '@nestjs/common';
import {
  RATING_MIN_TO_SHOW,
  ratingEligibility,
  renderTemplate,
  resolveOrgSettings,
  summarizeRatings,
  templateFor,
  waMeUrl,
  type RatingReplyInput,
  type RatingSubmitInput,
  type StayStatus,
} from '@pgos/shared';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { now, today } from '../common/clock';
import { toLocalDate } from '../common/convert';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { APP_CONFIG, type AppConfig } from '../config';
import { PlatformService } from '../platform/platform.service';
import { PrismaService } from '../prisma/prisma.service';
import { publicReview, scoresOf } from './ratings.data';

/**
 * PG ratings by verified residents. The owner (or manager) creates a private link for a stay
 * once it has lasted 30 days or has ended; the resident rates on the website through that link,
 * without logging in. Ratings are org data (RLS); the public page and the website read them
 * through prisma.asSystem, only by token or as anonymous summaries of published listings.
 */
@Injectable()
export class RatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly platform: PlatformService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private link(token: string): string {
    const base = (this.config.SITE_URL ?? this.config.PUBLIC_BASE_URL).replace(/\/+$/, '');
    return `${base}/rate/${token}`;
  }

  // ── Owner side ─────────────────────────────────────────────────────────

  /** The private rating link for a stay, with the WhatsApp text. Repeat calls return the same link. */
  async invite(ctx: OrgContext, stayId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stay = await tx.stay.findUnique({ where: { id: stayId }, include: { tenant: true, property: true, rating: true } });
      if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
      assertPropertyAccess(ctx, stay.propertyId);
      let rating = stay.rating;
      if (!rating) {
        if (ratingEligibility({ status: stay.status as StayStatus, checkInDate: toLocalDate(stay.checkInDate) }, today()) !== 'OK') {
          throw new ApiError('RATING_TOO_SOON', 'A rating can be asked after 30 days of stay, or at check-out');
        }
        rating = await tx.propertyRating.create({
          data: { orgId: ctx.orgId, propertyId: stay.propertyId, stayId: stay.id, token: randomBytes(24).toString('base64url'), invitedBy: ctx.userId },
        });
        await this.audit.write(tx, ctx, { action: 'rating.invite', entity: 'property_ratings', entityId: rating.id, after: { stayId: stay.id } });
      }
      const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
      const overrides = resolveOrgSettings(org.settings).messageTemplates;
      const url = this.link(rating.token);
      const text = renderTemplate(templateFor('RATING_REQUEST', stay.tenant.language, overrides), {
        name: stay.tenant.name.split(' ')[0] ?? stay.tenant.name,
        pg_name: stay.property.name,
        rating_link: url,
      });
      return { id: rating.id, url, text, whatsappUrl: waMeUrl(stay.tenant.phone, text), submitted: !!rating.submittedAt };
    });
  }

  /** Per property: how many were asked and answered, and (from three) the summary and reviews. */
  async ownerList(ctx: OrgContext, propertyId?: string) {
    if (propertyId) assertPropertyAccess(ctx, propertyId);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const properties = await tx.property.findMany({ where: { id: propertyId ?? propertyScope(ctx) }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
      const rows = await tx.propertyRating.findMany({ where: { propertyId: { in: properties.map((p) => p.id) } }, orderBy: { submittedAt: 'desc' } });
      return properties.map((p) => {
        const mine = rows.filter((r) => r.propertyId === p.id);
        const submitted = mine.filter((r) => r.submittedAt);
        const visible = submitted.filter((r) => !r.hiddenAt);
        const summary = summarizeRatings(visible.map(scoresOf));
        return {
          propertyId: p.id,
          propertyName: p.name,
          invited: mine.length,
          received: submitted.length,
          minToShow: RATING_MIN_TO_SHOW,
          summary,
          // Individual reviews only once there are enough, so the owner cannot tell who wrote which.
          reviews: summary ? submitted.map((r) => ({ ...publicReview(r), hidden: !!r.hiddenAt, hiddenNote: r.hiddenNote })) : [],
        };
      });
    });
  }

  /** Owner's public reply to a review; an empty reply removes it. */
  async reply(ctx: OrgContext, id: string, input: RatingReplyInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.propertyRating.findUnique({ where: { id } });
      if (!before?.submittedAt) throw new ApiError('NOT_FOUND', 'Rating not found');
      assertPropertyAccess(ctx, before.propertyId);
      const reply = input.reply || null;
      const after = await tx.propertyRating.update({ where: { id }, data: { ownerReply: reply, ownerReplyAt: reply ? now() : null } });
      await this.audit.write(tx, ctx, { action: 'rating.reply', entity: 'property_ratings', entityId: id, before: { ownerReply: before.ownerReply }, after: { ownerReply: after.ownerReply } });
      return { id, ownerReply: after.ownerReply };
    });
  }

  // ── Resident (website, by private link) ────────────────────────────────

  async byToken(token: string) {
    return this.prisma.asSystem(async (tx) => {
      const r = await tx.propertyRating.findUnique({
        where: { token },
        include: { stay: { select: { tenant: { select: { name: true } } } }, property: { select: { name: true, city: true, listing: { select: { food: true, slug: true } } } } },
      });
      if (!r) throw new ApiError('NOT_FOUND', 'Rating link not found');
      return {
        propertyName: r.property.name,
        city: r.property.city,
        firstName: r.stay.tenant.name.split(' ')[0] ?? '',
        food: r.property.listing?.food ?? null,
        listingSlug: r.property.listing?.slug ?? null,
        submitted: !!r.submittedAt,
        scores: r.submittedAt ? scoresOf(r) : null,
        comment: r.comment,
      };
    });
  }

  /** The resident's scores. They may change them later through the same link. */
  async submit(token: string, input: RatingSubmitInput) {
    return this.prisma.asSystem(async (tx) => {
      const before = await tx.propertyRating.findUnique({ where: { token } });
      if (!before) throw new ApiError('NOT_FOUND', 'Rating link not found');
      const s = input.scores;
      const after = await tx.propertyRating.update({
        where: { id: before.id },
        data: {
          hygiene: s.HYGIENE,
          food: s.FOOD,
          safety: s.SAFETY,
          study: s.STUDY,
          maintenance: s.MAINTENANCE,
          value: s.VALUE,
          comment: input.comment,
          submittedAt: before.submittedAt ?? now(),
        },
      });
      // The owner's activity log shows that a rating came in, not what it says.
      await tx.auditLog.create({
        data: { orgId: before.orgId, actorUserId: null, action: before.submittedAt ? 'rating.update' : 'rating.submit', entity: 'property_ratings', entityId: before.id },
      });
      return { ok: true, submitted: !!after.submittedAt };
    });
  }

  // ── Platform admin ─────────────────────────────────────────────────────

  /** Newest reviews with a comment, across all PGs, for moderation. */
  async adminList(userId: string) {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.propertyRating.findMany({
        where: { submittedAt: { not: null }, comment: { not: '' } },
        include: { property: { select: { name: true, city: true } } },
        orderBy: { submittedAt: 'desc' },
        take: 200,
      });
      return rows.map((r) => ({ ...publicReview(r), propertyName: r.property.name, city: r.property.city, hidden: !!r.hiddenAt, hiddenNote: r.hiddenNote }));
    });
  }

  /** Hide or show a review; hiding needs a note. Logged on the platform and in the owner's log. */
  async adminSetHidden(userId: string, id: string, hidden: boolean, note: string | null) {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const before = await tx.propertyRating.findUnique({ where: { id } });
      if (!before?.submittedAt) throw new ApiError('NOT_FOUND', 'Rating not found');
      const after = await tx.propertyRating.update({ where: { id }, data: hidden ? { hiddenAt: now(), hiddenNote: note } : { hiddenAt: null, hiddenNote: null } });
      const change = { before: { hidden: !!before.hiddenAt, note: before.hiddenNote }, after: { hidden: !!after.hiddenAt, note: after.hiddenNote } };
      await this.platform.audit(tx, userId, { action: hidden ? 'admin.rating.hide' : 'admin.rating.show', entity: 'property_ratings', entityId: id, ...change });
      await tx.auditLog.create({ data: { orgId: before.orgId, actorUserId: userId, action: hidden ? 'rating.hide' : 'rating.show', entity: 'property_ratings', entityId: id, before: change.before, after: change.after } });
      return { id, ...change.after };
    });
  }
}
