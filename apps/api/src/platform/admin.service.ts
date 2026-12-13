import { Inject, Injectable } from '@nestjs/common';
import type { ReviewDecisionInput, ReviewStatus } from '@pgos/shared';
import { ApiError } from '../common/api-error';
import { now } from '../common/clock';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { serializePartner } from './partners.service';
import { PlatformService } from './platform.service';

/**
 * Platform admin (Marketplace FSD §11): reviews PG listings and partners before they go public,
 * marks them verified after an in-person check, and sees platform-wide numbers. Reads across
 * organisations, so it runs as system; every decision is written to the platform audit log and,
 * for PG listings, to the owner's own audit log too.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Demo environment only (DEMO_MODE=true): empties every data table so the demo can be
   * built again from scratch. TRUNCATE skips the append-only row triggers. Migration history
   * is kept. Refused anywhere DEMO_MODE is off, so it can never touch real data.
   */
  async resetDemoData(userId: string, confirm: string) {
    if (this.config.DEMO_MODE !== 'true') throw new ApiError('FORBIDDEN_ROLE', 'Only allowed in the demo environment');
    await this.platform.assertAdmin(userId);
    if (confirm !== 'DELETE ALL DEMO DATA') throw new ApiError('VALIDATION_FAILED', 'confirm must be "DELETE ALL DEMO DATA"');
    const rows = await this.prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`;
    if (rows.length) {
      await this.prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
    }
    return { tablesEmptied: rows.length };
  }

  async summary(userId: string) {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const weekAgo = new Date(Date.now() - 7 * 86_400_000);
      const [orgs, properties, listings, partners, enquiries7d, partnerEnquiries7d, students, students7d] = await Promise.all([
        tx.organization.count(),
        tx.property.count({ where: { status: 'ACTIVE' } }),
        tx.propertyListing.groupBy({ by: ['reviewStatus'], where: { published: true }, _count: { _all: true } }),
        tx.partner.groupBy({ by: ['status'], _count: { _all: true } }),
        tx.enquiry.count({ where: { createdAt: { gte: weekAgo } } }),
        tx.partnerEnquiry.count({ where: { createdAt: { gte: weekAgo } } }),
        tx.student.count(),
        tx.student.count({ where: { createdAt: { gte: weekAgo } } }),
      ]);
      const by = (rows: { _count: { _all: number } }[], key: (r: never) => string) =>
        Object.fromEntries(rows.map((r) => [key(r as never), r._count._all])) as Partial<Record<ReviewStatus, number>>;
      return {
        organizations: orgs,
        properties,
        listings: by(listings, (r: { reviewStatus: string }) => r.reviewStatus),
        partners: by(partners, (r: { status: string }) => r.status),
        enquiries7d,
        partnerEnquiries7d,
        students,
        students7d,
      };
    });
  }

  /** Published PG listings by review status (default: waiting for review). */
  async listings(userId: string, status: ReviewStatus = 'PENDING') {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.propertyListing.findMany({
        where: { published: true, reviewStatus: status },
        include: { property: { select: { name: true, address: true, city: true, genderType: true, org: { select: { name: true } } } } },
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
      return rows.map((l) => ({
        id: l.id,
        slug: l.slug,
        name: l.property.name,
        orgName: l.property.org.name,
        address: l.property.address,
        city: l.property.city,
        gender: l.property.genderType,
        locality: l.locality,
        headline: l.headline,
        description: l.description,
        amenities: l.amenities,
        photos: l.photos,
        contactPhone: l.contactPhone,
        reviewStatus: l.reviewStatus,
        reviewNote: l.reviewNote,
        verified: !!l.verifiedAt,
        updatedAt: l.updatedAt.toISOString(),
      }));
    });
  }

  async reviewListing(userId: string, id: string, d: ReviewDecisionInput) {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const before = await tx.propertyListing.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Listing not found');
      const after = await tx.propertyListing.update({
        where: { id },
        data: {
          reviewStatus: d.status,
          reviewNote: d.status === 'APPROVED' ? (d.note ?? null) : d.note!,
          reviewedAt: now(),
          ...(d.verified === undefined ? {} : { verifiedAt: d.verified ? (before.verifiedAt ?? now()) : null }),
        },
      });
      const change = {
        before: { reviewStatus: before.reviewStatus, reviewNote: before.reviewNote, verified: !!before.verifiedAt },
        after: { reviewStatus: after.reviewStatus, reviewNote: after.reviewNote, verified: !!after.verifiedAt },
      };
      await this.platform.audit(tx, userId, { action: 'admin.listing.review', entity: 'property_listings', entityId: id, ...change });
      // The owner sees the decision in their own activity log.
      await tx.auditLog.create({ data: { orgId: before.orgId, actorUserId: userId, action: 'listing.review', entity: 'property_listings', entityId: id, before: change.before, after: change.after } });
      return { id, ...change.after };
    });
  }

  async partners(userId: string, status: ReviewStatus = 'PENDING') {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const rows = await tx.partner.findMany({ where: { status }, orderBy: { updatedAt: 'desc' }, take: 200 });
      return rows.map((p) => serializePartner(p, { private: true }));
    });
  }

  async reviewPartner(userId: string, id: string, d: ReviewDecisionInput) {
    await this.platform.assertAdmin(userId);
    return this.prisma.asSystem(async (tx) => {
      const before = await tx.partner.findUnique({ where: { id } });
      if (!before) throw new ApiError('NOT_FOUND', 'Partner not found');
      const after = await tx.partner.update({
        where: { id },
        data: {
          status: d.status,
          reviewNote: d.status === 'APPROVED' ? (d.note ?? null) : d.note!,
          reviewedAt: now(),
          ...(d.verified === undefined ? {} : { verifiedAt: d.verified ? (before.verifiedAt ?? now()) : null }),
        },
      });
      await this.platform.audit(tx, userId, {
        action: 'admin.partner.review',
        entity: 'partners',
        entityId: id,
        before: { status: before.status, reviewNote: before.reviewNote, verified: !!before.verifiedAt },
        after: { status: after.status, reviewNote: after.reviewNote, verified: !!after.verifiedAt },
      });
      return serializePartner(after, { private: true });
    });
  }
}
