import { Injectable } from '@nestjs/common';
import {
  PARTNER_APPLY_LIMIT_PER_DAY,
  ENQUIRY_LIMIT_PER_DAY,
  matchesQuery,
  partnerSlug,
  waMeUrl,
  type EnquiryStatus,
  type PartnerApplyInput,
  type PartnerEnquiryInput,
  type PartnerSearchInput,
  type PartnerUpdateInput,
} from '@pgos/shared';
import type { Partner } from '@prisma/client';
import { ApiError } from '../common/api-error';
import { now } from '../common/clock';
import { fromPaise, toPaise } from '../common/convert';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { PlatformService } from './platform.service';

/** Everything a partner record shows; `phone` (the login) only goes to the partner and admins. */
export function serializePartner(p: Partner, opts: { private: boolean }) {
  return {
    id: p.id,
    slug: p.slug,
    businessName: p.businessName,
    contactName: p.contactName,
    category: p.category,
    city: p.city,
    locality: p.locality,
    headline: p.headline,
    description: p.description,
    priceFromPaise: toPaise(p.priceFromPaise),
    priceUnit: p.priceUnit,
    timings: p.timings,
    offerings: p.offerings,
    photos: p.photos,
    mapUrl: p.mapUrl,
    contactPhone: p.contactPhone,
    available: p.available,
    verified: !!p.verifiedAt,
    updatedAt: p.updatedAt.toISOString(),
    ...(opts.private
      ? { phone: p.phone, status: p.status, reviewNote: p.reviewNote, reviewedAt: p.reviewedAt?.toISOString() ?? null, createdAt: p.createdAt.toISOString() }
      : {}),
  };
}

const PUBLIC = { status: 'APPROVED' as const };

/**
 * Partners (mess, tiffin, laundry, library, transport, essentials). Platform-level records:
 * they belong to the phone that applied, not to an organisation, so there is no RLS and every
 * method checks ownership itself.
 */
@Injectable()
export class PartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformService,
  ) {}

  // ── Public ────────────────────────────────────────────────────────────

  async apply(input: PartnerApplyInput) {
    return this.prisma.asSystem(async (tx) => {
      const recent = await tx.partner.count({ where: { phone: input.phone, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
      if (recent >= PARTNER_APPLY_LIMIT_PER_DAY) throw new ApiError('TOO_MANY_REQUESTS', 'Too many applications from this number today');
      const slug = await freeSlug(tx, partnerSlug(input.businessName, input.city));
      const p = await tx.partner.create({
        data: {
          slug,
          phone: input.phone,
          contactName: input.contactName,
          businessName: input.businessName,
          category: input.category,
          city: input.city,
          locality: input.locality,
          description: input.description,
          priceFromPaise: input.priceFromPaise === null ? null : fromPaise(input.priceFromPaise),
          priceUnit: input.priceUnit,
          contactPhone: input.phone,
          consentAt: now(),
        },
      });
      return { ok: true, id: p.id, status: p.status };
    });
  }

  /** Cities with approved partners, by category, for the website's directory. */
  async cities() {
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.partner.groupBy({ by: ['city', 'category'], where: PUBLIC, _count: { _all: true } });
      return rows.map((r) => ({ city: r.city, category: r.category, count: r._count._all }));
    });
  }

  async search(input: PartnerSearchInput) {
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.partner.findMany({
        where: {
          ...PUBLIC,
          city: { equals: input.city, mode: 'insensitive' },
          ...(input.category ? { category: input.category } : {}),
          ...(input.verified ? { verifiedAt: { not: null } } : {}),
          ...(input.available ? { available: true } : {}),
        },
        orderBy: [{ verifiedAt: { sort: 'desc', nulls: 'last' } }, { available: 'desc' }, { updatedAt: 'desc' }],
        take: 200,
      });
      const price = (p: (typeof rows)[number]) => (p.priceFromPaise === null ? null : Number(p.priceFromPaise));
      // No price goes last in both directions; ties keep the recommended order (verified, open, fresh).
      const last = (v: number | null, dir: 1 | -1) => (v === null ? Infinity : dir * v);
      const order: Record<typeof input.sort, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
        RECOMMENDED: () => 0,
        PRICE_ASC: (a, b) => last(price(a), 1) - last(price(b), 1),
        PRICE_DESC: (a, b) => last(price(a), -1) - last(price(b), -1),
        NEWEST: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      };
      const items = rows
        .filter((p) => matchesQuery([p.businessName, p.locality, p.headline, p.description, ...p.offerings], input.q))
        .map((p, i) => ({ p, i }))
        .sort((a, b) => order[input.sort](a.p, b.p) || a.i - b.i)
        .map(({ p }) => serializePartner(p, { private: false }));
      return { city: input.city, category: input.category ?? null, count: items.length, items };
    });
  }

  async detail(slug: string) {
    return this.prisma.asSystem(async (tx) => {
      const p = await tx.partner.findFirst({ where: { slug, ...PUBLIC } });
      if (!p) throw new ApiError('NOT_FOUND', 'Partner not found');
      const text = `Hello, I found ${p.businessName}${p.locality ? ` (${p.locality})` : ''} online and would like to know more.`;
      return { ...serializePartner(p, { private: false }), whatsappUrl: waMeUrl(p.contactPhone, text) };
    });
  }

  async enquire(slug: string, input: PartnerEnquiryInput, studentId: string | null = null) {
    return this.prisma.asSystem(async (tx) => {
      const p = await tx.partner.findFirst({ where: { slug, ...PUBLIC } });
      if (!p) throw new ApiError('NOT_FOUND', 'Partner not found');
      const recent = await tx.partnerEnquiry.count({ where: { partnerId: p.id, phone: input.phone, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
      if (recent >= ENQUIRY_LIMIT_PER_DAY) throw new ApiError('TOO_MANY_REQUESTS', 'Too many enquiries from this number today');
      await tx.partnerEnquiry.create({ data: { partnerId: p.id, name: input.name, phone: input.phone, message: input.message ?? null, consentAt: now(), studentId } });
      const text = [`Hello, I am ${input.name}. I would like to know about ${p.businessName}.`, input.message ?? ''].join(' ').trim();
      return { ok: true, whatsappUrl: waMeUrl(p.contactPhone, text) };
    });
  }

  // ── The partner (logged in with the phone that applied) ────────────────

  async mine(userId: string) {
    const phone = await this.platform.userPhone(userId);
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.partner.findMany({ where: { phone }, orderBy: { createdAt: 'asc' } });
      const counts = await tx.partnerEnquiry.groupBy({ by: ['partnerId'], where: { partnerId: { in: rows.map((r) => r.id) }, status: 'NEW' }, _count: { _all: true } });
      return rows.map((p) => ({ ...serializePartner(p, { private: true }), newEnquiries: counts.find((c) => c.partnerId === p.id)?._count._all ?? 0 }));
    });
  }

  /** Partner edits. An approved partner stays approved (admins can suspend); a rejected one goes back to review. */
  async update(userId: string, id: string, input: PartnerUpdateInput, asAdmin = false) {
    const phone = await this.platform.userPhone(userId);
    if (asAdmin) await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const before = await tx.partner.findUnique({ where: { id } });
      if (!before || (!asAdmin && before.phone !== phone)) throw new ApiError('NOT_FOUND', 'Partner not found');
      const after = await tx.partner.update({
        where: { id },
        data: {
          ...input,
          priceFromPaise: input.priceFromPaise === null ? null : fromPaise(input.priceFromPaise),
          ...(!asAdmin && before.status === 'REJECTED' ? { status: 'PENDING' as const } : {}),
        },
      });
      await this.platform.audit(tx, userId, { action: asAdmin ? 'admin.partner.update' : 'partner.update', entity: 'partners', entityId: id, before: serializePartner(before, { private: true }), after: serializePartner(after, { private: true }) });
      return serializePartner(after, { private: true });
    });
  }

  async enquiries(userId: string, partnerId: string) {
    await this.own(userId, partnerId);
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.partnerEnquiry.findMany({ where: { partnerId }, include: { partner: { select: { businessName: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
      return rows.map((e) => ({
        id: e.id,
        name: e.name,
        phone: e.phone,
        message: e.message,
        status: e.status,
        createdAt: e.createdAt.toISOString(),
        whatsappUrl: waMeUrl(e.phone, `Hello ${e.name}, thank you for asking about ${e.partner.businessName}.`),
      }));
    });
  }

  async updateEnquiry(userId: string, enquiryId: string, status: EnquiryStatus) {
    const e = await this.prisma.asSystem((tx) => tx.partnerEnquiry.findUnique({ where: { id: enquiryId } }));
    if (!e) throw new ApiError('NOT_FOUND', 'Enquiry not found');
    await this.own(userId, e.partnerId);
    return this.prisma.asSystem(async (tx) => {
      const after = await tx.partnerEnquiry.update({ where: { id: enquiryId }, data: { status } });
      await this.platform.audit(tx, userId, { action: 'partner.enquiry.update', entity: 'partner_enquiries', entityId: enquiryId, before: { status: e.status }, after: { status } });
      return { id: enquiryId, status: after.status };
    });
  }

  /** The logged-in phone owns this partner (else NOT_FOUND). */
  async own(userId: string, partnerId: string): Promise<void> {
    const phone = await this.platform.userPhone(userId);
    const p = await this.prisma.asSystem((tx) => tx.partner.findUnique({ where: { id: partnerId }, select: { phone: true } }));
    if (!p || p.phone !== phone) throw new ApiError('NOT_FOUND', 'Partner not found');
  }
}

async function freeSlug(tx: Tx, base: string): Promise<string> {
  const taken = new Set((await tx.partner.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((t) => t.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}
