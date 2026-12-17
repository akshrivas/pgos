import { Inject, Injectable } from '@nestjs/common';
import {
  STUDENT_LINK_DAYS,
  depositBalance,
  formatINR,
  ratingEligibility,
  receiptUrl,
  referralCodeFrom,
  resolvePropertySettings,
  studentLinkText,
  toISTDate,
  upiPayUrl,
  waMeUrl,
  type Language,
  type StayStatus,
  type StudentLinkKind,
} from '@pgos/shared';
import type { Prisma, StudentLink } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { hmac, randomToken } from '../auth/crypto';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { now, today } from '../common/clock';
import { toLocalDate, toPaise } from '../common/convert';
import { assertPropertyAccess } from '../common/scope';
import { APP_CONFIG, type AppConfig } from '../config';
import { LaundryService } from '../laundry/laundry.service';
import { MessService } from '../mess/mess.service';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { StudentsService } from '../students/students.service';
import { currentAllocation } from '../tenants/tenants.service';
import { loadLedger } from '../tenants/ledger';

const OPEN_STAY = ['ACTIVE', 'NOTICE'];
const STAY_INCLUDE = {
  property: { select: { id: true, name: true, address: true, city: true, upiId: true, upiName: true, settings: true, listing: { select: { slug: true, contactPhone: true, published: true, reviewStatus: true } } } },
  allocations: { orderBy: { startDate: 'asc' }, include: { room: { select: { id: true, number: true, billingMode: true } }, bed: { select: { id: true, label: true } } } },
  rating: { select: { token: true, submittedAt: true } },
  referralCode: { select: { code: true } },
} satisfies Prisma.StayInclude;
type PortalStay = Prisma.StayGetPayload<{ include: typeof STAY_INCLUDE }>;

type Target = { kind: 'PG'; orgId: string; tenantId: string } | { kind: 'MESS'; partnerId: string; memberId: string } | { kind: 'LAUNDRY'; partnerId: string; customerId: string };

/**
 * Student portal ("My Kota"). An owner or partner creates a private connect link for one of their
 * records (tenant, mess member, laundry customer) and sends it on WhatsApp to that person's own
 * number; the signed-in student who opens it is connected. One active connection per record: a
 * newer claim (the link was sent again) replaces the older one. student_links is platform-level and
 * only reached here, as system, with the student id or the owner's checked record id.
 */
@Injectable()
export class StudentLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly students: StudentsService,
    private readonly mess: MessService,
    private readonly laundry: LaundryService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private site(): string {
    return (this.config.SITE_URL ?? this.config.PUBLIC_BASE_URL).replace(/\/+$/, '');
  }

  private hash(token: string): string {
    return hmac(this.config.JWT_REFRESH_PEPPER, `student-link:${token}`);
  }

  private where(t: Target): Prisma.StudentLinkWhereInput {
    if (t.kind === 'PG') return { kind: 'PG', tenantId: t.tenantId };
    if (t.kind === 'MESS') return { kind: 'MESS', messMemberId: t.memberId };
    return { kind: 'LAUNDRY', laundryCustomerId: t.customerId };
  }

  /** A fresh private link; earlier unused links for the same record stop working. */
  private async issue(t: Target, createdBy: string, who: { name: string; phone: string }, business: string, lang: Language) {
    const token = randomToken(24);
    const at = now();
    await this.prisma.asSystem(async (tx) => {
      await tx.studentLink.updateMany({ where: { ...this.where(t), studentId: null, revokedAt: null }, data: { revokedAt: at } });
      await tx.studentLink.create({
        data: {
          kind: t.kind,
          orgId: t.kind === 'PG' ? t.orgId : null,
          tenantId: t.kind === 'PG' ? t.tenantId : null,
          partnerId: t.kind === 'PG' ? null : t.partnerId,
          messMemberId: t.kind === 'MESS' ? t.memberId : null,
          laundryCustomerId: t.kind === 'LAUNDRY' ? t.customerId : null,
          tokenHash: this.hash(token),
          expiresAt: new Date(at.getTime() + STUDENT_LINK_DAYS * 86_400_000),
          createdBy,
        },
      });
    });
    const url = `${this.site()}/connect/${token}`;
    const text = studentLinkText(lang, { name: who.name, business, link: url });
    return { url, text, whatsappUrl: waMeUrl(who.phone, text), expiresInDays: STUDENT_LINK_DAYS };
  }

  /** Whether the record is connected to a student account, and to whom (first name only). */
  private async statusOf(t: Target) {
    return this.prisma.asSystem(async (tx) => {
      const active = await tx.studentLink.findFirst({ where: { ...this.where(t), studentId: { not: null }, revokedAt: null }, include: { student: { select: { name: true } } }, orderBy: { linkedAt: 'desc' } });
      const pending = await tx.studentLink.count({ where: { ...this.where(t), studentId: null, revokedAt: null, expiresAt: { gt: now() } } });
      return { connected: !!active, studentName: active?.student?.name ?? null, linkedAt: active?.linkedAt?.toISOString() ?? null, pending: pending > 0 };
    });
  }

  private async disconnect(t: Target) {
    return this.prisma.asSystem((tx) => tx.studentLink.updateMany({ where: { ...this.where(t), revokedAt: null }, data: { revokedAt: now() } }));
  }

  // ── Owner (PG) ────────────────────────────────────────────────────────

  /** Tenants are org-wide; a Manager may act only if the tenant's latest stay is in their properties. */
  private async ownerTenant(ctx: OrgContext, tenantId: string) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      if (!tenant) throw new ApiError('NOT_FOUND', 'Tenant not found');
      const latest = await tx.stay.findFirst({ where: { tenantId }, orderBy: { checkInDate: 'desc' }, include: { property: { select: { name: true } } } });
      if (ctx.role !== 'OWNER' && latest) assertPropertyAccess(ctx, latest.propertyId);
      const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { name: true } });
      return { tenant, business: latest?.property.name ?? org.name };
    });
  }

  async tenantLink(ctx: OrgContext, tenantId: string) {
    const { tenant, business } = await this.ownerTenant(ctx, tenantId);
    const out = await this.issue({ kind: 'PG', orgId: ctx.orgId, tenantId }, ctx.userId, tenant, business, tenant.language);
    await this.prisma.withOrg(ctx.orgId, (tx) => this.audit.write(tx, ctx, { action: 'student.link', entity: 'tenants', entityId: tenantId }));
    return out;
  }

  async tenantStatus(ctx: OrgContext, tenantId: string) {
    await this.ownerTenant(ctx, tenantId);
    return this.statusOf({ kind: 'PG', orgId: ctx.orgId, tenantId });
  }

  async tenantDisconnect(ctx: OrgContext, tenantId: string) {
    await this.ownerTenant(ctx, tenantId);
    await this.disconnect({ kind: 'PG', orgId: ctx.orgId, tenantId });
    await this.prisma.withOrg(ctx.orgId, (tx) => this.audit.write(tx, ctx, { action: 'student.unlink', entity: 'tenants', entityId: tenantId }));
    return this.statusOf({ kind: 'PG', orgId: ctx.orgId, tenantId });
  }

  // ── Partners (mess / tiffin, laundry) ─────────────────────────────────

  async messLink(userId: string, partnerId: string, memberId: string, lang: Language) {
    const { partner, member } = await this.mess.memberForLink(userId, partnerId, memberId);
    return this.issue({ kind: 'MESS', partnerId, memberId }, userId, member, partner.businessName, lang);
  }

  async messStatus(userId: string, partnerId: string, memberId: string) {
    await this.mess.memberForLink(userId, partnerId, memberId);
    return this.statusOf({ kind: 'MESS', partnerId, memberId });
  }

  async messDisconnect(userId: string, partnerId: string, memberId: string) {
    await this.mess.memberForLink(userId, partnerId, memberId);
    await this.disconnect({ kind: 'MESS', partnerId, memberId });
    return this.statusOf({ kind: 'MESS', partnerId, memberId });
  }

  async laundryLink(userId: string, partnerId: string, customerId: string, lang: Language) {
    const { partner, customer } = await this.laundry.customerForLink(userId, partnerId, customerId);
    return this.issue({ kind: 'LAUNDRY', partnerId, customerId }, userId, customer, partner.businessName, lang);
  }

  async laundryStatus(userId: string, partnerId: string, customerId: string) {
    await this.laundry.customerForLink(userId, partnerId, customerId);
    return this.statusOf({ kind: 'LAUNDRY', partnerId, customerId });
  }

  async laundryDisconnect(userId: string, partnerId: string, customerId: string) {
    await this.laundry.customerForLink(userId, partnerId, customerId);
    await this.disconnect({ kind: 'LAUNDRY', partnerId, customerId });
    return this.statusOf({ kind: 'LAUNDRY', partnerId, customerId });
  }

  // ── Student (website) ─────────────────────────────────────────────────

  private async usable(token: string): Promise<StudentLink> {
    const link = await this.prisma.asSystem((tx) => tx.studentLink.findUnique({ where: { tokenHash: this.hash(token) } }));
    if (!link || link.revokedAt || link.studentId || link.expiresAt <= now()) {
      throw new ApiError('STUDENT_LINK_INVALID', 'This link has expired or was already used. Ask for a new one.');
    }
    return link;
  }

  /** What the connect page shows before sign-in: whose account it is (first name) and where. */
  async preview(token: string) {
    const link = await this.usable(token);
    const { business, name } = await this.describe(link);
    return { kind: link.kind as StudentLinkKind, business, firstName: name.trim().split(/\s+/)[0] ?? name };
  }

  private async describe(link: StudentLink): Promise<{ business: string; name: string }> {
    if (link.kind === 'PG') {
      return this.prisma.withOrg(link.orgId!, async (tx) => {
        const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: link.tenantId! } });
        const stay = await tx.stay.findFirst({ where: { tenantId: tenant.id }, orderBy: { checkInDate: 'desc' }, include: { property: { select: { name: true } } } });
        const org = await tx.organization.findUniqueOrThrow({ where: { id: link.orgId! }, select: { name: true } });
        return { business: stay?.property.name ?? org.name, name: tenant.name };
      });
    }
    const partner = await this.prisma.asSystem((tx) => tx.partner.findUniqueOrThrow({ where: { id: link.partnerId! }, select: { businessName: true } }));
    const name = await this.prisma.withPartner(link.partnerId!, async (tx) =>
      link.kind === 'MESS'
        ? (await tx.messMember.findUniqueOrThrow({ where: { id: link.messMemberId! } })).name
        : (await tx.laundryCustomer.findUniqueOrThrow({ where: { id: link.laundryCustomerId! } })).name,
    );
    return { business: partner.businessName, name };
  }

  async claim(studentToken: string | undefined, token: string) {
    const studentId = await this.students.requireStudentId(studentToken);
    const link = await this.usable(token);
    const at = now();
    await this.prisma.asSystem(async (tx) => {
      // Only one person is connected to a record: the newest claim replaces any older one.
      await tx.studentLink.updateMany({ where: { ...this.whereOf(link), id: { not: link.id }, revokedAt: null }, data: { revokedAt: at } });
      const claimed = await tx.studentLink.updateMany({ where: { id: link.id, studentId: null, revokedAt: null }, data: { studentId, linkedAt: at } });
      if (claimed.count !== 1) throw new ApiError('STUDENT_LINK_INVALID', 'This link was already used');
    });
    if (link.kind === 'PG') {
      await this.prisma.withOrg(link.orgId!, (tx) =>
        tx.auditLog.create({ data: { orgId: link.orgId!, actorUserId: null, action: 'student.connect', entity: 'tenants', entityId: link.tenantId, after: { studentId } } }),
      );
    }
    return { id: link.id, kind: link.kind };
  }

  private whereOf(link: StudentLink): Prisma.StudentLinkWhereInput {
    if (link.kind === 'PG') return { kind: 'PG', tenantId: link.tenantId };
    if (link.kind === 'MESS') return { kind: 'MESS', messMemberId: link.messMemberId };
    return { kind: 'LAUNDRY', laundryCustomerId: link.laundryCustomerId };
  }

  private async mine(studentToken: string | undefined, id: string): Promise<StudentLink> {
    const studentId = await this.students.requireStudentId(studentToken);
    const link = await this.prisma.asSystem((tx) => tx.studentLink.findFirst({ where: { id, studentId, revokedAt: null } }));
    if (!link) throw new ApiError('NOT_FOUND', 'Not connected');
    return link;
  }

  async leave(studentToken: string | undefined, id: string) {
    const link = await this.mine(studentToken, id);
    await this.prisma.asSystem((tx) => tx.studentLink.update({ where: { id: link.id }, data: { revokedAt: now() } }));
    if (link.kind === 'PG') {
      await this.prisma.withOrg(link.orgId!, (tx) =>
        tx.auditLog.create({ data: { orgId: link.orgId!, actorUserId: null, action: 'student.unlink', entity: 'tenants', entityId: link.tenantId, after: { by: 'student' } } }),
      );
    }
    return { ok: true };
  }

  /** Everything the student is connected to, PGs first. */
  async portal(studentToken: string | undefined) {
    const studentId = await this.students.requireStudentId(studentToken);
    const links = await this.prisma.asSystem((tx) => tx.studentLink.findMany({ where: { studentId, revokedAt: null }, orderBy: { linkedAt: 'desc' } }));
    const pg = [], mess = [], laundry = [];
    for (const l of links) {
      if (l.kind === 'PG') {
        const v = await this.pgView(l);
        if (v) pg.push(v);
      } else if (l.kind === 'MESS') {
        const v = await this.mess.studentView(l.partnerId!, l.messMemberId!);
        mess.push({ linkId: l.id, ...v, payUrl: v.business.upiId && v.member.balancePaise > 0 ? upiPayUrl({ upiId: v.business.upiId, payeeName: v.business.name, amountPaise: v.member.balancePaise, note: 'Mess bill' }) : null });
      } else {
        const v = await this.laundry.studentView(l.partnerId!, l.laundryCustomerId!);
        laundry.push({ linkId: l.id, ...v, payUrl: v.business.upiId && v.customer.balancePaise > 0 ? upiPayUrl({ upiId: v.business.upiId, payeeName: v.business.name, amountPaise: v.customer.balancePaise, note: 'Laundry bill' }) : null });
      }
    }
    return { pg, mess, laundry };
  }

  private async pgView(l: StudentLink) {
    return this.prisma.withOrg(l.orgId!, async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { id: l.tenantId! } });
      if (!tenant) return null;
      const stays = await tx.stay.findMany({ where: { tenantId: tenant.id }, orderBy: { checkInDate: 'desc' }, include: STAY_INCLUDE });
      const stay = stays.find((s) => s.status !== 'CLOSED') ?? stays[0] ?? null;
      if (!stay) return { linkId: l.id, tenantName: tenant.name, stay: null };
      return { linkId: l.id, tenantName: tenant.name, ...(await this.stayView(tx, stay)) };
    });
  }

  private async stayView(tx: Tx, stay: PortalStay) {
    const { state, payments } = await loadLedger(tx, stay.id);
    const deposits = await tx.depositEntry.findMany({ where: { stayId: stay.id } });
    const alloc = currentAllocation(stay);
    const p = stay.property;
    const listing = p.listing;
    const reversed = new Set(payments.map((x) => x.reversesPaymentId).filter(Boolean));
    const open = OPEN_STAY.includes(stay.status);
    const reward = resolvePropertySettings(p.settings).referralRewardPaise;
    const canRate = !!stay.rating || ratingEligibility({ status: stay.status as StayStatus, checkInDate: toLocalDate(stay.checkInDate)! }, today()) === 'OK';
    const duesPaise = Math.max(state.balancePaise, 0);
    return {
      property: {
        name: p.name,
        address: [p.address, p.city].filter(Boolean).join(', '),
        slug: listing?.published && listing.reviewStatus === 'APPROVED' ? listing.slug : null,
        whatsapp: listing?.contactPhone ?? null,
      },
      stay: {
        status: stay.status,
        checkInDate: toLocalDate(stay.checkInDate),
        expectedCheckoutDate: toLocalDate(stay.expectedCheckoutDate),
        checkOutDate: toLocalDate(stay.checkOutDate),
        room: alloc?.room.number ?? null,
        bed: alloc?.bed?.label ?? null,
        rentPaise: alloc ? toPaise(alloc.rentPaise) : null,
      },
      money: {
        duesPaise,
        overduePaise: state.overduePaise,
        creditPaise: state.creditPaise,
        oldestDueDate: state.oldestDueDate,
        depositHeldPaise: depositBalance(deposits.map((d) => ({ type: d.type, amountPaise: toPaise(d.amountPaise) }))),
      },
      payUrl: open && p.upiId && duesPaise > 0 ? upiPayUrl({ upiId: p.upiId, payeeName: p.upiName ?? p.name, amountPaise: duesPaise, note: `Rent ${p.name}` }) : null,
      payments: payments
        .filter((x) => !x.reversesPaymentId && !reversed.has(x.id))
        .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
        .slice(0, 12)
        .map((x) => ({
          date: toISTDate(x.receivedAt),
          amountPaise: toPaise(x.amountPaise),
          method: x.method,
          purpose: x.purpose,
          receiptNo: x.receiptNo,
          receiptUrl: x.receiptToken ? receiptUrl(this.config.PUBLIC_BASE_URL, x.receiptToken) : null,
        })),
      rating: canRate ? { submitted: !!stay.rating?.submittedAt } : null,
      referral: open && reward > 0 ? { rewardPaise: reward, reward: formatINR(reward) } : null,
    };
  }

  /** The private rating page for the student's stay (same link the owner would send). */
  async ratingLink(studentToken: string | undefined, id: string) {
    const link = await this.mine(studentToken, id);
    if (link.kind !== 'PG') throw new ApiError('NOT_FOUND', 'Not a PG');
    return this.prisma.withOrg(link.orgId!, async (tx) => {
      const stay = await tx.stay.findFirst({ where: { tenantId: link.tenantId! }, orderBy: { checkInDate: 'desc' }, include: { rating: true } });
      if (!stay) throw new ApiError('NOT_FOUND', 'No stay yet');
      let rating = stay.rating;
      if (!rating) {
        if (ratingEligibility({ status: stay.status as StayStatus, checkInDate: toLocalDate(stay.checkInDate)! }, today()) !== 'OK') {
          throw new ApiError('RATING_TOO_SOON', 'You can rate after 30 days of stay, or when you leave');
        }
        rating = await tx.propertyRating.create({ data: { orgId: link.orgId!, propertyId: stay.propertyId, stayId: stay.id, token: randomBytes(24).toString('base64url'), invitedBy: link.createdBy } });
        await tx.auditLog.create({ data: { orgId: link.orgId!, actorUserId: null, action: 'rating.invite', entity: 'property_ratings', entityId: rating.id, after: { stayId: stay.id, by: 'student' } } });
      }
      return { url: `${this.site()}/rate/${rating.token}` };
    });
  }

  /** The student's own referral link to share with friends (only while referrals are on and they live there). */
  async referralLink(studentToken: string | undefined, id: string) {
    const link = await this.mine(studentToken, id);
    if (link.kind !== 'PG') throw new ApiError('NOT_FOUND', 'Not a PG');
    return this.prisma.withOrg(link.orgId!, async (tx) => {
      const stay = await tx.stay.findFirst({ where: { tenantId: link.tenantId!, status: { in: ['ACTIVE', 'NOTICE'] } }, include: { property: true, referralCode: true } });
      if (!stay) throw new ApiError('STAY_NOT_ACTIVE', 'Only a current resident can invite friends');
      const reward = resolvePropertySettings(stay.property.settings).referralRewardPaise;
      if (reward <= 0) throw new ApiError('REFERRAL_OFF', 'This PG has no referral reward right now');
      let code = stay.referralCode;
      for (let attempt = 0; !code && attempt < 5; attempt++) {
        const candidate = referralCodeFrom(randomBytes(8));
        const taken = await this.prisma.asSystem((sys) => sys.referralCode.findUnique({ where: { code: candidate }, select: { id: true } }));
        if (!taken) {
          code = await tx.referralCode.create({ data: { orgId: link.orgId!, propertyId: stay.propertyId, stayId: stay.id, code: candidate, createdBy: link.createdBy } });
          await tx.auditLog.create({ data: { orgId: link.orgId!, actorUserId: null, action: 'referral.link', entity: 'referral_codes', entityId: code.id, after: { stayId: stay.id, code: code.code, by: 'student' } } });
        }
      }
      if (!code) throw new ApiError('INTERNAL', 'Could not make a referral code');
      const url = `${this.site()}/r/${code.code}`;
      const text = `I stay at ${stay.property.name}. Ask about a room through my link: ${url}`;
      return { url, reward: formatINR(reward), shareUrl: waMeUrl(null, text) };
    });
  }
}
