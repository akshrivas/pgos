import { addDays, rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { approveListings, bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** "Bring a friend": tenant link → friend enquires → checks in → Owner rewards with a rent discount. */
describe('Referrals', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function setup(phone = '9876543210', reward = rupees(500)) {
    const owner = await signUpOwner(t, phone, {
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Kota' },
      rooms: [{ from: '101', to: '104', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }],
    });
    const h = bearer(owner.token);
    await t
      .http()
      .put(`/v1/properties/${owner.propertyId}/listing`)
      .set(h)
      .send({ published: true, food: 'VEG', contactPhone: '9876500001', description: 'Clean rooms near the coaching centres.' })
      .expect(200);
    await approveListings(t);
    if (reward) await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ referralRewardPaise: reward }).expect(200);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const beds = grid.body.rooms.flatMap((r: { id: string; beds: { id: string }[] }) => r.beds.map((b) => ({ roomId: r.id, bedId: b.id })));
    let n = 0;
    async function checkIn(name: string, tenantPhone: string, daysAgo = 0) {
      const tenant = await t.http().post('/v1/tenants').set(h).send({ name, phone: tenantPhone }).expect(201);
      const res = await t
        .http()
        .post('/v1/stays')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .send({ tenantId: tenant.body.id, ...beds[n++], checkInDate: addDays(todayIST(), -daysAgo), rentPaise: rupees(7000) })
        .expect(201);
      return { stayId: res.body.stay.id as string, referralId: res.body.referralId as string | null, tenantId: tenant.body.id as string };
    }
    return { owner, h, checkIn };
  }

  const slug = 'sai-shree-pg-kota';
  const enquire = (phone: string, name: string, referralCode?: string) =>
    t.http().post(`/v1/public/listings/${slug}/enquiries`).send({ name, phone, consent: true, referralCode });

  it('REF-API-1 a friend who enquires through the link and moves in earns the tenant a rent discount, once', async () => {
    const { owner, h, checkIn } = await setup();
    const rahul = await checkIn('Rahul Verma', '9000000001', 5);

    const link = await t.http().post(`/v1/stays/${rahul.stayId}/referral-link`).set(h).expect(201);
    expect(link.body.url).toMatch(/\/r\/[A-Z2-9]{8}$/);
    expect(link.body.text).toContain('₹500');
    expect(link.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);
    const code = link.body.code as string;
    expect((await t.http().post(`/v1/stays/${rahul.stayId}/referral-link`).set(h).expect(201)).body.code).toBe(code);

    // The website reads the code: first name and the PG page to open; nothing else.
    const pub = await t.http().get(`/v1/public/referrals/${code.toLowerCase()}`).expect(200);
    expect(pub.body).toEqual({ code, firstName: 'Rahul', propertyName: 'Sai Shree PG', city: 'Kota', listingSlug: slug, active: true });
    await t.http().get('/v1/public/referrals/ZZZZZZZZ').expect(404);

    // Rahul cannot refer himself; a bad code is ignored; the friend's enquiry is recorded.
    await enquire('9000000001', 'Rahul Verma', code).expect(201);
    await enquire('9000000077', 'Someone', 'NOTACODE').expect(201);
    await enquire('9000000002', 'Aman Gupta', code).expect(201);
    let list = await t.http().get('/v1/referrals').set(h).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ status: 'ENQUIRED', source: 'LINK', referrer: { name: 'Rahul Verma' }, friend: { name: 'Aman Gupta', phone: '+919000000002' } });
    const enquiries = await t.http().get('/v1/enquiries').set(h).expect(200);
    expect(enquiries.body.find((e: { name: string }) => e.name === 'Aman Gupta').referredBy).toBe('Rahul Verma');

    // No reward for an enquiry alone.
    const early = await t.http().post(`/v1/referrals/${list.body[0].id}/reward`).set(h).send({}).expect(409);
    expect(early.body.code).toBe('REFERRAL_NOT_PENDING');

    // Aman checks in: the referral is joined automatically.
    const aman = await checkIn('Aman Gupta', '9000000002');
    expect(aman.referralId).toBe(list.body[0].id);
    list = await t.http().get('/v1/referrals').set(h).expect(200);
    expect(list.body[0]).toMatchObject({ status: 'JOINED', rewardPaise: rupees(500), friend: { stayId: aman.stayId } });

    // A Manager can share links but not give money.
    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const m = bearer((await login(t, '9123456789')).accessToken);
    expect((await t.http().post(`/v1/referrals/${list.body[0].id}/reward`).set(m).send({}).expect(403)).body.code).toBe('FORBIDDEN_ROLE');

    // Owner rewards: a ₹500 DISCOUNT on Rahul's stay, and only once.
    const before = await t.http().get(`/v1/stays/${rahul.stayId}/ledger`).set(h).expect(200);
    const paid = await t.http().post(`/v1/referrals/${list.body[0].id}/reward`).set(h).send({}).expect(201);
    expect(paid.body).toMatchObject({ status: 'REWARDED', amountPaise: rupees(500) });
    expect(paid.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);
    const charge = await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.findUniqueOrThrow({ where: { id: paid.body.chargeId } }));
    expect(charge).toMatchObject({ kind: 'DISCOUNT', stayId: rahul.stayId, note: 'Referral reward: Aman Gupta' });
    expect(Number(charge.amountPaise)).toBe(-rupees(500));
    const after = await t.http().get(`/v1/stays/${rahul.stayId}/ledger`).set(h).expect(200);
    expect(after.body.balancePaise).toBe(before.body.balancePaise - rupees(500));
    const twice = await t.http().post(`/v1/referrals/${list.body[0].id}/reward`).set(h).send({}).expect(409);
    expect(twice.body.code).toBe('REFERRAL_NOT_PENDING');

    // Marking Aman as referred again (by hand) is refused.
    const again = await t.http().post('/v1/referrals').set(h).send({ referrerStayId: rahul.stayId, referredStayId: aman.stayId }).expect(409);
    expect(again.body.code).toBe('REFERRAL_EXISTS');

    const actions = await t.prisma.withOrg(owner.orgId, (tx) => tx.auditLog.findMany({ where: { entity: 'referrals' }, select: { action: true } }));
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['referral.joined', 'referral.reward']));
  });

  it('REF-API-2 walk-in referrals by hand, declining with a reason, and referrals switched off', async () => {
    const { h, checkIn, owner } = await setup('9876543211');
    const rahul = await checkIn('Rahul Verma', '9000000001', 5);
    const vikas = await checkIn('Vikas Jain', '9000000003');
    // Without an enquiry, a plain check-in is not linked.
    expect(vikas.referralId).toBeNull();

    expect((await t.http().post('/v1/referrals').set(h).send({ referrerStayId: rahul.stayId, referredStayId: rahul.stayId }).expect(409)).body.code).toBe('REFERRAL_SELF');
    const made = await t.http().post('/v1/referrals').set(h).send({ referrerStayId: rahul.stayId, referredStayId: vikas.stayId }).expect(201);
    expect(made.body).toMatchObject({ status: 'JOINED', rewardPaise: rupees(500) });

    await t.http().post(`/v1/referrals/${made.body.id}/decline`).set(h).send({ note: '' }).expect(400);
    await t.http().post(`/v1/referrals/${made.body.id}/decline`).set(h).send({ note: 'Came on his own' }).expect(201);
    expect((await t.http().post(`/v1/referrals/${made.body.id}/reward`).set(h).send({}).expect(409)).body.code).toBe('REFERRAL_NOT_PENDING');
    // A declined one can be recorded again, then rewarded with a different amount.
    const redo = await t.http().post('/v1/referrals').set(h).send({ referrerStayId: rahul.stayId, referredStayId: vikas.stayId }).expect(201);
    expect(redo.body.id).toBe(made.body.id);
    const paid = await t.http().post(`/v1/referrals/${made.body.id}/reward`).set(h).send({ amountPaise: rupees(300) }).expect(201);
    expect(paid.body.amountPaise).toBe(rupees(300));

    // Reward 0 switches referrals off.
    await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ referralRewardPaise: 0 }).expect(200);
    expect((await t.http().post(`/v1/stays/${vikas.stayId}/referral-link`).set(h).expect(409)).body.code).toBe('REFERRAL_OFF');
  });
});
