import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { SMS_PROVIDER, type SmsProvider } from '../src/auth/sms.provider';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/prisma/prisma.service';

/** Captures OTPs instead of sending SMS. */
export class FakeSms implements SmsProvider {
  readonly codes = new Map<string, string>();
  async sendOtp(phone: string, code: string): Promise<void> {
    this.codes.set(phone, code);
  }
}

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  sms: FakeSms;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(override: (b: TestingModuleBuilder) => TestingModuleBuilder = (b) => b): Promise<TestApp> {
  const sms = new FakeSms();
  const moduleRef = await override(Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SMS_PROVIDER).useValue(sms)).compile();
  const app = moduleRef.createNestApplication({ logger: ['error'] });
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService), sms, http: () => request(app.getHttpServer()) };
}

const TABLES = [
  'laundry_idempotency_keys', 'laundry_settings', 'laundry_payments', 'laundry_charges', 'laundry_orders', 'laundry_customers', 'laundry_plans', 'laundry_services',
  'mess_idempotency_keys', 'mess_settings', 'mess_menus', 'mess_payments', 'mess_charges', 'mess_punches', 'mess_leaves', 'mess_members', 'mess_plans',
  'student_sessions', 'partner_enquiries', 'partners', 'platform_audit', 'enquiries', 'property_ratings', 'referrals', 'referral_codes', 'property_listings', 'attendance_marks', 'audit_log', 'idempotency_keys', 'message_log', 'payment_allocations', 'deposit_entries', 'payments',
  'charges', 'stay_allocations', 'stays', 'tenants', 'expenses', 'receipt_counters', 'beds', 'rooms',
  'properties', 'invites', 'memberships', 'organizations', 'auth_sessions', 'otp_challenges', 'users', 'students',
];

/** TRUNCATE bypasses the append-only row triggers, which is what tests want. */
export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} CASCADE`);
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  currentOrgId: string | null;
  user: { id: string; phone: string };
  memberships: { orgId: string; role: string; propertyIds: string[] }[];
  needsOnboarding: boolean;
  isPlatformAdmin: boolean;
  partners: { id: string; businessName: string; status: string }[];
}

export async function login(t: TestApp, phone: string): Promise<Session> {
  await t.http().post('/v1/auth/otp/send').send({ phone }).expect(200);
  const normalized = `+91${phone.replace(/\D/g, '').slice(-10)}`;
  const code = t.sms.codes.get(normalized);
  if (!code) throw new Error(`no OTP captured for ${normalized}`);
  const res = await t.http().post('/v1/auth/otp/verify').send({ phone, code, deviceId: 'test-device' }).expect(200);
  return res.body as Session;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Owner signs up and onboards with one property; returns the org-scoped token. */
export async function signUpOwner(t: TestApp, phone: string, extra: Record<string, unknown> = {}) {
  const session = await login(t, phone);
  const res = await t
    .http()
    .post('/v1/onboarding')
    .set(bearer(session.accessToken))
    .send({
      name: 'Asha',
      language: 'hi',
      orgName: 'Asha PGs',
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Pune' },
      ...extra,
    })
    .expect(201);
  return { session, token: res.body.accessToken as string, orgId: res.body.currentOrgId as string, propertyId: res.body.property.id as string, body: res.body };
}

/** Platform admin review is tested in platform.e2e; other suites approve published listings directly. */
export async function approveListings(t: TestApp): Promise<void> {
  await t.prisma.asSystem((tx) => tx.propertyListing.updateMany({ where: { published: true }, data: { reviewStatus: 'APPROVED' } }));
}
