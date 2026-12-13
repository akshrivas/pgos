import { Inject, Injectable } from '@nestjs/common';
import {
  STUDENT_SESSION_DAYS,
  studentNeedsProfile,
  type StudentDemoLoginInput,
  type StudentGoogleLoginInput,
  type StudentProfile,
  type StudentProfileInput,
} from '@pgos/shared';
import type { Student } from '@prisma/client';
import { hmac, randomToken } from '../auth/crypto';
import { ApiError } from '../common/api-error';
import { now } from '../common/clock';
import { toLocalDate } from '../common/convert';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { GOOGLE_VERIFIER, type GoogleVerifier } from './google-verifier';

export function serializeStudent(s: Student): StudentProfile {
  return {
    id: s.id,
    name: s.name,
    email: s.email,
    photoUrl: s.photoUrl,
    phone: s.phone,
    exam: s.exam,
    coaching: s.coaching,
    city: s.city,
    targetYear: s.targetYear,
    provider: s.provider,
    needsProfile: studentNeedsProfile(s),
    createdAt: s.createdAt.toISOString(),
  };
}

/**
 * Student accounts on the website. Sign-in is Google (or a demo sign-in when DEMO_MODE=true);
 * the browser keeps an opaque session token, of which only an HMAC is stored. Students are
 * platform-level records, so every query runs as system with an explicit student id.
 */
@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GOOGLE_VERIFIER) private readonly google: GoogleVerifier,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private hash(token: string): string {
    return hmac(this.config.JWT_REFRESH_PEPPER, `student:${token}`);
  }

  private expiry(at: Date): Date {
    return new Date(at.getTime() + STUDENT_SESSION_DAYS * 86_400_000);
  }

  /** Which sign-in options the website should show. */
  options() {
    return { google: this.google.enabled, demo: this.config.DEMO_MODE === 'true' };
  }

  async loginWithGoogle(input: StudentGoogleLoginInput) {
    const id = await this.google.verify(input.idToken);
    return this.signIn('GOOGLE', id.sub, {
      email: id.email,
      emailVerified: id.emailVerified,
      name: id.name ?? id.email?.split('@')[0] ?? 'Student',
      photoUrl: id.picture,
    });
  }

  async loginDemo(input: StudentDemoLoginInput) {
    if (this.config.DEMO_MODE !== 'true') throw new ApiError('STUDENT_LOGIN_UNAVAILABLE', 'Demo sign-in is only for the demo site');
    return this.signIn('DEMO', randomToken(12), { email: null, emailVerified: false, name: input.name, photoUrl: null });
  }

  private async signIn(
    provider: 'GOOGLE' | 'DEMO',
    subject: string,
    identity: { email: string | null; emailVerified: boolean; name: string; photoUrl: string | null },
  ) {
    const at = now();
    const token = randomToken();
    return this.prisma.asSystem(async (tx) => {
      // Google's name, email and photo refresh on every sign-in; the profile the student typed stays.
      const student = await tx.student.upsert({
        where: { provider_providerSubject: { provider, providerSubject: subject } },
        create: { provider, providerSubject: subject, ...identity, consentAt: at, lastLoginAt: at },
        update: { email: identity.email, emailVerified: identity.emailVerified, photoUrl: identity.photoUrl, lastLoginAt: at },
      });
      await tx.studentSession.create({ data: { studentId: student.id, tokenHash: this.hash(token), expiresAt: this.expiry(at) } });
      return { token, expiresInDays: STUDENT_SESSION_DAYS, student: serializeStudent(student) };
    });
  }

  /** The signed-in student, or null for a missing, expired or signed-out token. Slides the session. */
  async optionalStudentId(token: string | undefined): Promise<string | null> {
    if (!token || token.length < 20 || token.length > 200) return null;
    const at = now();
    return this.prisma.asSystem(async (tx) => {
      const s = await tx.studentSession.findUnique({ where: { tokenHash: this.hash(token) } });
      if (!s || s.revokedAt || s.expiresAt <= at) return null;
      if (at.getTime() - s.lastUsedAt.getTime() > 3_600_000) {
        await tx.studentSession.update({ where: { id: s.id }, data: { lastUsedAt: at, expiresAt: this.expiry(at) } });
      }
      return s.studentId;
    });
  }

  async requireStudentId(token: string | undefined): Promise<string> {
    const id = await this.optionalStudentId(token);
    if (!id) throw new ApiError('UNAUTHENTICATED', 'Please sign in again');
    return id;
  }

  async me(token: string | undefined): Promise<StudentProfile> {
    const id = await this.requireStudentId(token);
    return this.prisma.asSystem(async (tx) => serializeStudent(await tx.student.findUniqueOrThrow({ where: { id } })));
  }

  async updateProfile(token: string | undefined, input: StudentProfileInput): Promise<StudentProfile> {
    const id = await this.requireStudentId(token);
    return this.prisma.asSystem(async (tx) =>
      serializeStudent(
        await tx.student.update({
          where: { id },
          data: { name: input.name, phone: input.phone, exam: input.exam, coaching: input.coaching, city: input.city, targetYear: input.targetYear },
        }),
      ),
    );
  }

  async logout(token: string | undefined): Promise<{ ok: true }> {
    if (token) {
      await this.prisma.asSystem((tx) => tx.studentSession.updateMany({ where: { tokenHash: this.hash(token), revokedAt: null }, data: { revokedAt: now() } }));
    }
    return { ok: true };
  }

  /** The PGs and services this student has asked, newest first. */
  async enquiries(token: string | undefined) {
    const id = await this.requireStudentId(token);
    return this.prisma.asSystem(async (tx) => {
      const [pg, partner] = await Promise.all([
        tx.enquiry.findMany({
          where: { studentId: id },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { property: { select: { name: true, listing: { select: { slug: true } } } } },
        }),
        tx.partnerEnquiry.findMany({
          where: { studentId: id },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { partner: { select: { businessName: true, slug: true, category: true } } },
        }),
      ]);
      return [
        ...pg.map((e) => ({
          id: e.id,
          kind: 'PG' as const,
          name: e.property.name,
          slug: e.property.listing?.slug ?? null,
          status: e.status,
          sharing: e.sharing,
          moveIn: e.moveIn ? toLocalDate(e.moveIn) : null,
          createdAt: e.createdAt.toISOString(),
        })),
        ...partner.map((e) => ({
          id: e.id,
          kind: 'SERVICE' as const,
          name: e.partner.businessName,
          slug: e.partner.slug,
          category: e.partner.category,
          status: e.status,
          createdAt: e.createdAt.toISOString(),
        })),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }
}
