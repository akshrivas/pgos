import { Injectable } from '@nestjs/common';
import {
  deriveBedOccupancy,
  ENQUIRY_LIMIT_PER_DAY,
  formatDisplayDate,
  isAcRoom,
  listingScore,
  matchesQuery,
  ratingRankPoints,
  listingSlug,
  summarizeListing,
  waMeUrl,
  type EnquiryCreateInput,
  type EnquiryUpdateInput,
  type ListingRoom,
  type ListingUpdateInput,
  type PublicSearchInput,
  type StayStatus,
} from '@pgos/shared';
import type { PropertyListing } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { now } from '../common/clock';
import { fromLocalDate, toLocalDate, toPaise } from '../common/convert';
import { assertPropertyAccess, propertyScope } from '../common/scope';
import { ReferralsService } from '../referrals/referrals.service';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { loadRatings } from '../ratings/ratings.data';

/** Public means: the owner published it and a platform admin approved it. */
const PUBLIC = { published: true, reviewStatus: 'APPROVED' as const };

type ListingRow = PropertyListing & { property: { id: string; name: string; address: string; city: string; genderType: 'BOYS' | 'GIRLS' | 'COED' } };

/**
 * Public listings (customer website) and enquiries. Owners edit and publish a listing per
 * property; vacancy and rent are read live from the room grid. Public reads go through
 * prisma.asSystem and only ever return published listings of active properties.
 */
@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly referrals: ReferralsService,
  ) {}

  // ── Owner side ─────────────────────────────────────────────────────────

  /** The property exists in this org and the caller may work on it. */
  async assertProperty(ctx: OrgContext, propertyId: string): Promise<void> {
    assertPropertyAccess(ctx, propertyId);
    const found = await this.prisma.withOrg(ctx.orgId, (tx) => tx.property.findUnique({ where: { id: propertyId }, select: { id: true } }));
    if (!found) throw new ApiError('NOT_FOUND', 'Property not found');
  }

  async getForOwner(ctx: OrgContext, propertyId: string) {
    assertPropertyAccess(ctx, propertyId);
    const owner = await this.prisma.user.findUnique({ where: { id: ctx.userId }, select: { phone: true } });
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const property = await tx.property.findUnique({ where: { id: propertyId } });
      if (!property) throw new ApiError('NOT_FOUND', 'Property not found');
      const listing = await tx.propertyListing.findUnique({ where: { propertyId } });
      const live = (await this.liveSummaries(tx, [propertyId])).get(propertyId)!;
      if (listing) return { ...serializeListing(listing), exists: true, summary: live };
      return {
        exists: false,
        slug: listingSlug(property.name, property.city),
        published: false,
        locality: '',
        headline: '',
        description: '',
        food: 'NONE',
        amenities: [],
        nearby: [],
        rules: '',
        contactPhone: owner?.phone ?? '',
        photos: [],
        mapUrl: null,
        publishedAt: null,
        updatedAt: null,
        reviewStatus: 'PENDING',
        reviewNote: null,
        verified: false,
        summary: live,
      };
    });
  }

  async save(ctx: OrgContext, propertyId: string, input: ListingUpdateInput) {
    assertPropertyAccess(ctx, propertyId);
    const property = await this.prisma.withOrg(ctx.orgId, (tx) => tx.property.findUnique({ where: { id: propertyId } }));
    if (!property) throw new ApiError('NOT_FOUND', 'Property not found');
    // Slugs are unique across all businesses, so the free one is found outside this org's view.
    const existing = await this.prisma.withOrg(ctx.orgId, (tx) => tx.propertyListing.findUnique({ where: { propertyId } }));
    const slug = existing?.slug ?? (await this.freeSlug(listingSlug(property.name, property.city)));
    try {
      return await this.prisma.withOrg(ctx.orgId, async (tx) => {
        const data = {
          published: input.published,
          locality: input.locality,
          headline: input.headline,
          description: input.description,
          food: input.food,
          amenities: input.amenities,
          nearby: input.nearby,
          rules: input.rules,
          contactPhone: input.contactPhone,
          photos: input.photos,
          mapUrl: input.mapUrl,
          publishedAt: input.published ? (existing?.publishedAt ?? now()) : existing?.publishedAt ?? null,
          // A rejected listing goes back for review when the owner publishes again; approved and
          // suspended ones keep their status (only a platform admin changes those).
          ...(input.published && existing?.reviewStatus === 'REJECTED' ? { reviewStatus: 'PENDING' as const } : {}),
        };
        const saved = existing
          ? await tx.propertyListing.update({ where: { propertyId }, data })
          : await tx.propertyListing.create({ data: { ...data, orgId: ctx.orgId, propertyId, slug } });
        await this.audit.write(tx, ctx, { action: 'listing.update', entity: 'property_listings', entityId: saved.id, before: existing ? serializeListing(existing) : null, after: serializeListing(saved) });
        const live = (await this.liveSummaries(tx, [propertyId])).get(propertyId)!;
        return { ...serializeListing(saved), exists: true, summary: live };
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ApiError('SLUG_TAKEN', 'This web address is already in use');
      throw e;
    }
  }

  async enquiries(ctx: OrgContext, propertyId?: string) {
    if (propertyId) assertPropertyAccess(ctx, propertyId);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const rows = await tx.enquiry.findMany({
        where: { propertyId: propertyId ?? propertyScope(ctx) },
        include: { property: { select: { name: true } }, referral: { select: { status: true, referrerStay: { select: { tenant: { select: { name: true } } } } } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      return rows.map((e) => ({
        id: e.id,
        propertyId: e.propertyId,
        propertyName: e.property.name,
        name: e.name,
        phone: e.phone,
        message: e.message,
        moveIn: e.moveIn ? toLocalDate(e.moveIn) : null,
        sharing: e.sharing,
        status: e.status,
        referredBy: e.referral ? e.referral.referrerStay.tenant.name : null,
        createdAt: e.createdAt.toISOString(),
        whatsappUrl: waMeUrl(e.phone, `Hello ${e.name}, thank you for asking about ${e.property.name}.`),
      }));
    });
  }

  async updateEnquiry(ctx: OrgContext, id: string, input: EnquiryUpdateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const before = await tx.enquiry.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Enquiry not found');
      assertPropertyAccess(ctx, before.propertyId);
      const after = await tx.enquiry.update({ where: { id }, data: { status: input.status } });
      await this.audit.write(tx, ctx, { action: 'enquiry.update', entity: 'enquiries', entityId: id, before: { status: before.status }, after: { status: after.status } });
      return { id, status: after.status };
    });
  }

  // ── Public side ────────────────────────────────────────────────────────

  /** Cities that have at least one published listing, for the home page. */
  async cities() {
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.propertyListing.findMany({ where: { ...PUBLIC, property: { status: 'ACTIVE' } }, select: { property: { select: { city: true } } } });
      const counts = new Map<string, number>();
      for (const r of rows) {
        const city = r.property.city.trim();
        if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
      }
      return [...counts.entries()].map(([city, listings]) => ({ city, listings })).sort((a, b) => b.listings - a.listings);
    });
  }

  async search(input: PublicSearchInput) {
    return this.prisma.asSystem(async (tx) => {
      const listings = (await tx.propertyListing.findMany({
        where: { ...PUBLIC, property: { status: 'ACTIVE', city: { equals: input.city, mode: 'insensitive' } } },
        include: { property: { select: { id: true, name: true, address: true, city: true, genderType: true } } },
      })) as ListingRow[];
      const live = await this.liveSummaries(tx, listings.map((l) => l.propertyId));
      const ratings = await loadRatings(tx, listings.map((l) => l.propertyId));
      const today = now().getTime();
      const scored = listings
        .map((l) => ({ l, s: live.get(l.propertyId)!, rating: ratings.get(l.propertyId)?.summary ?? null }))
        .filter(({ l, s, rating }) => {
          if (input.gender && l.property.genderType !== input.gender && l.property.genderType !== 'COED') return false;
          if (input.maxRentPaise && (s.minRentPaise === null || s.minRentPaise > input.maxRentPaise)) return false;
          if (input.sharing && !s.options.some((o) => o.sharing === input.sharing)) return false;
          if (input.ac && !s.hasAc) return false;
          if (input.food && l.food === 'NONE') return false;
          if (input.vacantOnly && s.vacantBeds === 0) return false;
          if (input.verified && !l.verifiedAt) return false;
          if (input.minRating && (!rating || rating.average < input.minRating)) return false;
          if (input.amenities?.length) {
            // AC and food come from the rooms and the food option too, not only the ticked list.
            const has = new Set<string>(l.amenities);
            if (s.hasAc) has.add('AC');
            if (l.food !== 'NONE') has.add('FOOD');
            if (!input.amenities.every((a) => has.has(a))) return false;
          }
          return matchesQuery([l.property.name, l.locality, l.property.address, l.headline, ...l.nearby], input.q);
        })
        .map(({ l, s, rating }) => ({
          s,
          rating,
          score:
            ratingRankPoints(rating) +
            listingScore({
              vacantBeds: s.vacantBeds,
              photos: l.photos.length,
              hasDescription: l.description.length >= 80,
              nearby: l.nearby.length,
              amenities: l.amenities.length,
              daysSinceUpdate: Math.floor((today - l.updatedAt.getTime()) / 86_400_000),
            }),
          item: {
            slug: l.slug,
            name: l.property.name,
            city: l.property.city,
            locality: l.locality,
            gender: l.property.genderType,
            headline: l.headline,
            food: l.food,
            photo: l.photos[0] ?? null,
            verified: !!l.verifiedAt,
            amenities: l.amenities,
            nearby: l.nearby.slice(0, 2),
            summary: s,
            rating: rating ? { average: rating.average, count: rating.count } : null,
          },
        }));
      type Row = (typeof scored)[number];
      // Missing values (no rent set, no ratings yet) always go last, whichever way the sort runs.
      const last = (v: number | null, dir: 1 | -1) => (v === null ? Infinity : dir * v);
      const order: Record<typeof input.sort, (a: Row, b: Row) => number> = {
        RECOMMENDED: () => 0,
        RENT_ASC: (a, b) => last(a.s.minRentPaise, 1) - last(b.s.minRentPaise, 1),
        RENT_DESC: (a, b) => last(a.s.minRentPaise, -1) - last(b.s.minRentPaise, -1),
        RATING: (a, b) => last(a.rating?.average ?? null, -1) - last(b.rating?.average ?? null, -1) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0),
        FREE_BEDS: (a, b) => b.s.vacantBeds - a.s.vacantBeds,
      };
      const items = scored
        .sort((a, b) => order[input.sort](a, b) || b.score - a.score || a.item.name.localeCompare(b.item.name))
        .slice(0, 100)
        .map((x) => x.item);
      return { city: input.city, count: items.length, items };
    });
  }

  async detail(slug: string) {
    return this.prisma.asSystem(async (tx) => {
      const l = (await tx.propertyListing.findFirst({
        where: { slug, ...PUBLIC, property: { status: 'ACTIVE' } },
        include: { property: { select: { id: true, name: true, address: true, city: true, genderType: true } } },
      })) as ListingRow | null;
      if (!l) throw new ApiError('NOT_FOUND', 'Listing not found');
      const s = (await this.liveSummaries(tx, [l.propertyId])).get(l.propertyId)!;
      const ratings = (await loadRatings(tx, [l.propertyId], 20)).get(l.propertyId)!;
      const text = `Hello, I found ${l.property.name}${l.locality ? ` (${l.locality})` : ''} online and would like to know about a room.`;
      return {
        slug: l.slug,
        name: l.property.name,
        address: l.property.address,
        city: l.property.city,
        locality: l.locality,
        gender: l.property.genderType,
        headline: l.headline,
        description: l.description,
        food: l.food,
        amenities: l.amenities,
        nearby: l.nearby,
        rules: l.rules,
        photos: l.photos,
        mapUrl: l.mapUrl,
        contactPhone: l.contactPhone,
        whatsappUrl: waMeUrl(l.contactPhone, text),
        verified: !!l.verifiedAt,
        updatedAt: l.updatedAt.toISOString(),
        summary: s,
        ratings: ratings.summary ? { ...ratings.summary, reviews: ratings.reviews } : null,
      };
    });
  }

  async createEnquiry(slug: string, input: EnquiryCreateInput, studentId: string | null = null) {
    return this.prisma.asSystem(async (tx) => {
      const l = await tx.propertyListing.findFirst({ where: { slug, ...PUBLIC, property: { status: 'ACTIVE' } }, include: { property: { select: { name: true } } } });
      if (!l) throw new ApiError('NOT_FOUND', 'Listing not found');
      const recent = await tx.enquiry.count({ where: { propertyId: l.propertyId, phone: input.phone, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
      if (recent >= ENQUIRY_LIMIT_PER_DAY) throw new ApiError('TOO_MANY_REQUESTS', 'Too many enquiries from this number today');
      const enquiry = await tx.enquiry.create({
        data: {
          orgId: l.orgId,
          propertyId: l.propertyId,
          name: input.name,
          phone: input.phone,
          message: input.message ?? null,
          moveIn: input.moveIn ? fromLocalDate(input.moveIn) : null,
          sharing: input.sharing ?? null,
          consentAt: now(),
          studentId,
        },
      });
      await this.referrals.onEnquiry(tx, enquiry, input.referralCode);
      const parts = [`Hello, I am ${input.name}. I would like a room at ${l.property.name}.`];
      if (input.sharing) parts.push(`Sharing: ${input.sharing}.`);
      if (input.moveIn) parts.push(`From ${formatDisplayDate(input.moveIn)}.`);
      if (input.message) parts.push(input.message);
      return { ok: true, whatsappUrl: waMeUrl(l.contactPhone, parts.join(' ')) };
    });
  }

  // ── Live vacancy from the room grid ────────────────────────────────────

  /** Three queries for any number of properties: rooms with beds, and the open allocations. */
  private async liveSummaries(tx: Tx, propertyIds: readonly string[]) {
    const out = new Map<string, ReturnType<typeof summarizeListing>>();
    if (propertyIds.length === 0) return out;
    const ids = [...new Set(propertyIds)];
    const rooms = await tx.room.findMany({ where: { propertyId: { in: ids }, status: 'ACTIVE' }, include: { beds: true } });
    const open = await tx.stayAllocation.findMany({
      where: { room: { propertyId: { in: ids } }, endDate: null, stay: { status: { in: ['ACTIVE', 'NOTICE'] } } },
      select: { roomId: true, bedId: true, stay: { select: { status: true } } },
    });
    const byProperty = new Map<string, ListingRoom[]>(ids.map((id) => [id, []]));
    for (const room of rooms) {
      const wholeRoom = open.find((a) => a.roomId === room.id && a.bedId === null);
      const activeBeds = room.beds.filter((b) => b.status !== 'BLOCKED');
      const vacant = activeBeds.filter((bed) => {
        const alloc = wholeRoom ?? open.find((a) => a.bedId === bed.id);
        return deriveBedOccupancy(bed.status, (alloc?.stay.status as StayStatus | undefined) ?? null) === 'VACANT';
      }).length;
      const isWhole = room.billingMode === 'ROOM';
      const rent = isWhole ? toPaise(room.roomRentPaise ?? 0n) : Math.min(...activeBeds.map((b) => toPaise(b.bedRentPaise)).filter((r) => r > 0), Infinity);
      byProperty.get(room.propertyId)!.push({
        sharing: room.sharing,
        rentPaise: Number.isFinite(rent) ? rent : 0,
        wholeRoom: isWhole,
        ac: isAcRoom(room.amenities),
        totalBeds: activeBeds.length,
        // A whole-room let is free only when nobody holds the room.
        vacantBeds: isWhole ? (vacant === activeBeds.length ? activeBeds.length : 0) : vacant,
      });
    }
    for (const id of ids) out.set(id, summarizeListing(byProperty.get(id)!));
    return out;
  }

  private async freeSlug(base: string): Promise<string> {
    const taken = await this.prisma.asSystem((tx) => tx.propertyListing.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } }));
    const set = new Set(taken.map((t) => t.slug));
    if (!set.has(base)) return base;
    for (let i = 2; ; i++) if (!set.has(`${base}-${i}`)) return `${base}-${i}`;
  }
}

function serializeListing(l: PropertyListing) {
  return {
    slug: l.slug,
    published: l.published,
    locality: l.locality,
    headline: l.headline,
    description: l.description,
    food: l.food,
    amenities: l.amenities,
    nearby: l.nearby,
    rules: l.rules,
    contactPhone: l.contactPhone,
    photos: l.photos,
    mapUrl: l.mapUrl,
    publishedAt: l.publishedAt?.toISOString() ?? null,
    updatedAt: l.updatedAt.toISOString(),
    reviewStatus: l.reviewStatus,
    reviewNote: l.reviewNote,
    verified: !!l.verifiedAt,
  };
}
