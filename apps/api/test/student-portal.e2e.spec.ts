import { addDays, rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../src/common/api-error';
import { GOOGLE_VERIFIER, type GoogleIdentity, type GoogleVerifier } from '../src/students/google-verifier';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

class FakeGoogle implements GoogleVerifier {
  enabled = true;
  async verify(idToken: string): Promise<GoogleIdentity> {
    const m = /^google:(\w+)-padding-for-length$/.exec(idToken);
    if (!m) throw new ApiError('GOOGLE_TOKEN_INVALID');
    return { sub: m[1]!, email: `${m[1]}@gmail.com`, emailVerified: true, name: `Student ${m[1]}`, picture: null as unknown as string };
  }
}

/** Student portal ("My Kota"): private connect links from the PG owner, mess and laundry; the student's view. */
describe('Student portal', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp((b) => b.overrideProvider(GOOGLE_VERIFIER).useValue(new FakeGoogle()));
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(async () => {
    delete process.env.PGOS_TEST_NOW;
    await t.app.close();
  });

  const st = (token: string) => ({ 'x-student-token': token });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  async function student(sub: string) {
    const r = await t.http().post('/v1/public/students/google').send({ idToken: `google:${sub}-padding-for-length`, consent: true }).expect(200);
    return r.body.token as string;
  }
  const tokenOf = (url: string) => url.split('/connect/')[1]!;

  async function pg() {
    const owner = await signUpOwner(t, '9876543210', {
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Kota' },
      rooms: [{ from: '101', to: '102', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }],
    });
    const h = bearer(owner.token);
    await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ referralRewardPaise: rupees(500) }).expect(200);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const bed = { roomId: grid.body.rooms[0].id, bedId: grid.body.rooms[0].beds[0].id };
    const tenant = (await t.http().post('/v1/tenants').set(h).send({ name: 'Rahul Verma', phone: '9000000001' }).expect(201)).body;
    const stay = (
      await t.http().post('/v1/stays').set(h).set(key()).send({ tenantId: tenant.id, ...bed, checkInDate: addDays(todayIST(), -40), rentPaise: rupees(7000), depositPaise: rupees(5000) }).expect(201)
    ).body.stay;
    return { owner, h, tenantId: tenant.id as string, stayId: stay.id as string };
  }

  it('PORTAL-1: owner sends the link, the student connects once and sees bed, dues, receipts; rating and referral', async () => {
    const { h, tenantId, stayId } = await pg();
    await t.http().post('/v1/payments').set(h).set(key()).send({ stayId, amountPaise: rupees(3000), method: 'UPI' }).expect(201);

    expect((await t.http().get(`/v1/tenants/${tenantId}/student-link`).set(h).expect(200)).body).toMatchObject({ connected: false, pending: false });
    const link = (await t.http().post(`/v1/tenants/${tenantId}/student-link`).set(h).expect(201)).body;
    expect(link.url).toMatch(/\/connect\/[\w-]{20,}$/);
    expect(decodeURIComponent(link.whatsappUrl)).toContain('Sai Shree PG');
    expect(link.whatsappUrl).toContain('wa.me/919000000001');
    const token = tokenOf(link.url);

    // Preview without login: first name only.
    expect((await t.http().get(`/v1/public/student-links/${token}`).expect(200)).body).toEqual({ kind: 'PG', business: 'Sai Shree PG', firstName: 'Rahul' });
    await t.http().post('/v1/public/students/me/links').send({ token }).expect(401);

    const riya = await student('riya');
    const claimed = (await t.http().post('/v1/public/students/me/links').set(st(riya)).send({ token }).expect(200)).body;
    expect(claimed.kind).toBe('PG');
    // Used links are dead, for anyone.
    const other = await student('other');
    expect((await t.http().post('/v1/public/students/me/links').set(st(other)).send({ token }).expect(410)).body.code).toBe('STUDENT_LINK_INVALID');
    await t.http().get(`/v1/public/student-links/${token}`).expect(410);

    expect((await t.http().get(`/v1/tenants/${tenantId}/student-link`).set(h).expect(200)).body).toMatchObject({ connected: true, studentName: 'Student riya' });

    const portal = (await t.http().get('/v1/public/students/me/portal').set(st(riya)).expect(200)).body;
    expect(portal.mess).toEqual([]);
    expect(portal.pg).toHaveLength(1);
    const p = portal.pg[0];
    expect(p).toMatchObject({ tenantName: 'Rahul Verma', property: { name: 'Sai Shree PG', address: 'MG Road, Kota' }, stay: { status: 'ACTIVE', room: '101', rentPaise: rupees(7000) } });
    expect(p.money.duesPaise).toBeGreaterThan(0);
    expect(p.payUrl).toContain('upi://pay?pa=asha%40okaxis');
    expect(p.payments[0]).toMatchObject({ amountPaise: rupees(3000), method: 'UPI' });
    expect(p.payments[0].receiptUrl).toContain('/r/');
    expect(p.rating).toEqual({ submitted: false });
    expect(p.referral).toMatchObject({ rewardPaise: rupees(500) });
    // Another student sees nothing of it.
    expect((await t.http().get('/v1/public/students/me/portal').set(st(other)).expect(200)).body.pg).toEqual([]);
    await t.http().post(`/v1/public/students/me/links/${p.linkId}/rating`).set(st(other)).expect(404);

    const rate = (await t.http().post(`/v1/public/students/me/links/${p.linkId}/rating`).set(st(riya)).expect(200)).body;
    expect(rate.url).toMatch(/\/rate\/[\w-]+$/);
    expect((await t.http().post(`/v1/public/students/me/links/${p.linkId}/rating`).set(st(riya)).expect(200)).body.url).toBe(rate.url);
    const ref = (await t.http().post(`/v1/public/students/me/links/${p.linkId}/referral`).set(st(riya)).expect(200)).body;
    expect(ref.url).toMatch(/\/r\/[A-Za-z0-9]+$/);
    expect((await t.http().post(`/v1/stays/${stayId}/referral-link`).set(h).expect(201)).body.code).toBe(ref.url.split('/r/')[1]);

    // Sending a new link and claiming it replaces the old connection.
    const again = tokenOf((await t.http().post(`/v1/tenants/${tenantId}/student-link`).set(h).expect(201)).body.url);
    await t.http().post('/v1/public/students/me/links').set(st(other)).send({ token: again }).expect(200);
    expect((await t.http().get('/v1/public/students/me/portal').set(st(riya)).expect(200)).body.pg).toEqual([]);
    expect((await t.http().get('/v1/public/students/me/portal').set(st(other)).expect(200)).body.pg).toHaveLength(1);

    // Owner disconnects.
    expect((await t.http().delete(`/v1/tenants/${tenantId}/student-link`).set(h).expect(200)).body.connected).toBe(false);
    expect((await t.http().get('/v1/public/students/me/portal').set(st(other)).expect(200)).body.pg).toEqual([]);

    const audit = await t.prisma.asSystem((tx) => tx.auditLog.findMany({ where: { action: { startsWith: 'student.' } }, select: { action: true } }));
    expect(audit.map((a) => a.action).sort()).toEqual(['student.connect', 'student.connect', 'student.link', 'student.link', 'student.unlink']);
  });

  it('PORTAL-2: an unused link stops working when a new one is sent, after 7 days, and the student can leave', async () => {
    const { h, tenantId } = await pg();
    const first = tokenOf((await t.http().post(`/v1/tenants/${tenantId}/student-link`).set(h).expect(201)).body.url);
    const second = tokenOf((await t.http().post(`/v1/tenants/${tenantId}/student-link`).set(h).expect(201)).body.url);
    await t.http().get(`/v1/public/student-links/${first}`).expect(410);
    await t.http().get(`/v1/public/student-links/${second}`).expect(200);
    await t.http().get('/v1/public/student-links/not-a-real-link-token-xyz').expect(410);

    process.env.PGOS_TEST_NOW = new Date(Date.now() + 8 * 86_400_000).toISOString();
    await t.http().get(`/v1/public/student-links/${second}`).expect(410);
    delete process.env.PGOS_TEST_NOW;

    const third = tokenOf((await t.http().post(`/v1/tenants/${tenantId}/student-link`).set(h).expect(201)).body.url);
    const riya = await student('riya');
    const { id } = (await t.http().post('/v1/public/students/me/links').set(st(riya)).send({ token: third }).expect(200)).body;
    await t.http().delete(`/v1/public/students/me/links/${id}`).set(st(riya)).expect(200);
    expect((await t.http().get('/v1/public/students/me/portal').set(st(riya)).expect(200)).body.pg).toEqual([]);
    expect((await t.http().get(`/v1/tenants/${tenantId}/student-link`).set(h).expect(200)).body.connected).toBe(false);
  });

  it('PORTAL-3: mess and laundry partners connect their customers; only the owner of the business can', async () => {
    process.env.PGOS_TEST_NOW = '2026-12-05T06:00:00+05:30';
    async function partner(phone: string, category: string, businessName: string) {
      await t.http().post('/v1/public/partners/apply').send({ businessName, contactName: 'Sunita Devi', phone, category, city: 'Kota', consent: true }).expect(201);
      const s = await login(t, phone);
      const ph = bearer(s.accessToken);
      const id = (await t.http().get('/v1/partner').set(ph).expect(200)).body[0].id as string;
      return { ph, id };
    }
    const mess = await partner('9811100001', 'MESS', 'Maa Annapurna Mess');
    const plan = (await t.http().post(`/v1/mess/${mess.id}/plans`).set(mess.ph).send({ name: 'Two meals', kind: 'MONTHLY', pricePaise: rupees(3400), meals: ['LUNCH', 'DINNER'] }).expect(201)).body;
    const member = (await t.http().post(`/v1/mess/${mess.id}/members`).set(mess.ph).set(key()).send({ name: 'Riya Sharma', phone: '9876500123', planId: plan.id, startDate: '2026-12-05' }).expect(201)).body.id;
    await t.http().put(`/v1/mess/${mess.id}/menu`).set(mess.ph).send({ date: '2026-12-05', meal: 'LUNCH', text: 'Dal, rice, roti' });

    const laundry = await partner('9811100002', 'LAUNDRY', 'Kota Wash');
    const lplan = (await t.http().post(`/v1/laundry/${laundry.id}/plans`).set(laundry.ph).send({ name: '12 kg', pricePaise: rupees(499), quotaGrams: 12000 }).expect(201)).body;
    const cust = (await t.http().post(`/v1/laundry/${laundry.id}/customers`).set(laundry.ph).set(key()).send({ name: 'Riya Sharma', phone: '9876500123', planId: lplan.id }).expect(201)).body.id;

    // Another partner cannot make a link for someone else's member.
    await t.http().post(`/v1/mess/${mess.id}/members/${member}/student-link`).set(laundry.ph).expect(404);

    const ml = (await t.http().post(`/v1/mess/${mess.id}/members/${member}/student-link?lang=hi`).set(mess.ph).expect(201)).body;
    expect(ml.whatsappUrl).toContain('wa.me/919876500123');
    const ll = (await t.http().post(`/v1/laundry/${laundry.id}/customers/${cust}/student-link`).set(laundry.ph).expect(201)).body;
    expect((await t.http().get(`/v1/public/student-links/${tokenOf(ml.url)}`).expect(200)).body).toEqual({ kind: 'MESS', business: 'Maa Annapurna Mess', firstName: 'Riya' });

    const riya = await student('riya');
    await t.http().post('/v1/public/students/me/links').set(st(riya)).send({ token: tokenOf(ml.url) }).expect(200);
    await t.http().post('/v1/public/students/me/links').set(st(riya)).send({ token: tokenOf(ll.url) }).expect(200);
    expect((await t.http().get(`/v1/mess/${mess.id}/members/${member}/student-link`).set(mess.ph).expect(200)).body).toMatchObject({ connected: true });

    const portal = (await t.http().get('/v1/public/students/me/portal').set(st(riya)).expect(200)).body;
    expect(portal.mess[0]).toMatchObject({ business: { name: 'Maa Annapurna Mess' }, member: { plan: { name: 'Two meals' }, balancePaise: rupees(3400) } });
    expect(portal.mess[0].payUrl).toBe(null); // no UPI id set
    expect(portal.laundry[0]).toMatchObject({ business: { name: 'Kota Wash' }, customer: { balancePaise: rupees(499), quotaLeftGrams: 12000 } });

    await t.http().delete(`/v1/laundry/${laundry.id}/customers/${cust}/student-link`).set(laundry.ph).expect(200);
    expect((await t.http().get('/v1/public/students/me/portal').set(st(riya)).expect(200)).body.laundry).toEqual([]);
  });
});
