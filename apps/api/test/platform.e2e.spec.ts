import { rupees } from '@pgos/shared';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** Marketplace FSD §8–§11: partners apply, platform admins review PG listings and partners. */
describe('Partners and platform admin review', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const ADMIN = '9000099999';
  const apply = (extra: Record<string, unknown> = {}) => ({
    businessName: 'Maa Annapurna Mess',
    contactName: 'Sunita Devi',
    phone: '9811100001',
    category: 'MESS',
    city: 'Kota',
    locality: 'Indra Vihar',
    description: 'Home-style veg thali, two meals a day.',
    priceFromPaise: rupees(3200),
    priceUnit: 'MONTH',
    consent: true,
    ...extra,
  });

  it('FR-PARTNER: a mess applies, stays hidden until approved, then the partner manages it and gets enquiries', async () => {
    const res = await t.http().post('/v1/public/partners/apply').send(apply()).expect(201);
    expect(res.body).toMatchObject({ ok: true, status: 'PENDING' });
    await t.http().post('/v1/public/partners/apply').send(apply({ consent: false })).expect(400);

    // Pending: not public.
    expect((await t.http().get('/v1/public/partners?city=Kota').expect(200)).body.count).toBe(0);
    await t.http().get('/v1/public/partners/maa-annapurna-mess-kota').expect(404);

    // The applicant logs in with the same phone: the session knows the partner, not an org.
    const partner = await login(t, '9811100001');
    expect(partner).toMatchObject({ needsOnboarding: true, isPlatformAdmin: false, partners: [{ businessName: 'Maa Annapurna Mess', status: 'PENDING' }] });
    const ph = bearer(partner.accessToken);

    // Only admins see the queue.
    await t.http().get('/v1/admin/partners').set(ph).expect(403);
    const admin = await login(t, ADMIN);
    expect(admin.isPlatformAdmin).toBe(true);
    const ah = bearer(admin.accessToken);
    const queue = await t.http().get('/v1/admin/partners').set(ah).expect(200);
    expect(queue.body).toHaveLength(1);
    const id = queue.body[0].id as string;

    // Rejecting needs a note; the partner sees it, fixes and goes back to review.
    await t.http().post(`/v1/admin/partners/${id}/review`).set(ah).send({ status: 'REJECTED' }).expect(400);
    await t.http().post(`/v1/admin/partners/${id}/review`).set(ah).send({ status: 'REJECTED', note: 'Add your timings' }).expect(201);
    const mine = await t.http().get('/v1/partner').set(ph).expect(200);
    expect(mine.body[0]).toMatchObject({ status: 'REJECTED', reviewNote: 'Add your timings' });
    const edit = { ...mine.body[0], timings: 'Lunch 12–2, dinner 8–10', offerings: ['2 meals a day – ₹3,200/month'], headline: 'Ghar jaisa khana' };
    const body = (({ businessName, contactName, category, city, locality, headline, description, priceFromPaise, priceUnit, timings, offerings, photos, mapUrl, contactPhone, available }) => ({ businessName, contactName, category, city, locality, headline, description, priceFromPaise, priceUnit, timings, offerings, photos, mapUrl, contactPhone, available }))(edit);
    expect((await t.http().put(`/v1/partner/${id}`).set(ph).send(body).expect(200)).body.status).toBe('PENDING');

    // Someone else cannot edit it.
    const stranger = await login(t, '9811100009');
    await t.http().put(`/v1/partner/${id}`).set(bearer(stranger.accessToken)).send(body).expect(404);

    await t.http().post(`/v1/admin/partners/${id}/review`).set(ah).send({ status: 'APPROVED', verified: true }).expect(201);
    const list = await t.http().get('/v1/public/partners?city=kota&category=MESS').expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ slug: 'maa-annapurna-mess-kota', verified: true, priceFromPaise: rupees(3200), timings: 'Lunch 12–2, dinner 8–10' });
    // The login phone and review data are never public.
    expect(list.body.items[0].phone).toBeUndefined();
    expect(list.body.items[0].status).toBeUndefined();
    expect((await t.http().get('/v1/public/partners?city=Kota&category=TIFFIN').expect(200)).body.count).toBe(0);
    expect((await t.http().get('/v1/public/partners?city=Kota&q=thali').expect(200)).body.count).toBe(1);

    // A student enquires; the partner sees and updates it.
    await t.http().post('/v1/public/partners/maa-annapurna-mess-kota/enquiries').send({ name: 'Rohit', phone: '9876500123' }).expect(400);
    const enq = await t.http().post('/v1/public/partners/maa-annapurna-mess-kota/enquiries').send({ name: 'Rohit', phone: '9876500123', message: 'Veg only?', consent: true }).expect(201);
    expect(enq.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919811100001\?text=/);
    const inbox = await t.http().get(`/v1/partner/${id}/enquiries`).set(ph).expect(200);
    expect(inbox.body[0]).toMatchObject({ name: 'Rohit', status: 'NEW' });
    await t.http().get(`/v1/partner/${id}/enquiries`).set(bearer(stranger.accessToken)).expect(404);
    await t.http().patch(`/v1/partner/enquiries/${inbox.body[0].id}`).set(ph).send({ status: 'CONTACTED' }).expect(200);

    // Suspended: gone from the site.
    await t.http().post(`/v1/admin/partners/${id}/review`).set(ah).send({ status: 'SUSPENDED', note: 'Complaints about hygiene' }).expect(201);
    expect((await t.http().get('/v1/public/partners?city=Kota').expect(200)).body.count).toBe(0);

    const audit = await t.prisma.asSystem((tx) => tx.platformAudit.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } }));
    expect(audit.map((a) => a.action)).toEqual(['admin.partner.review', 'partner.update', 'admin.partner.review', 'admin.partner.review']);
  });

  it('a PG listing waits for review; reject, resubmit, approve, verify, suspend', async () => {
    const owner = await signUpOwner(t, '9876543210', {
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Kota' },
      rooms: [{ from: '101', to: '102', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }],
    });
    const h = bearer(owner.token);
    const listing = { published: true, locality: 'Coral Park', description: 'Rooms near Allen', contactPhone: '9876500001' };
    expect((await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing).expect(200)).body.reviewStatus).toBe('PENDING');
    expect((await t.http().get('/v1/public/listings?city=Kota').expect(200)).body.count).toBe(0);

    // An owner is not an admin.
    await t.http().get('/v1/admin/listings').set(h).expect(403);
    const ah = bearer((await login(t, ADMIN)).accessToken);
    const summary = await t.http().get('/v1/admin/summary').set(ah).expect(200);
    expect(summary.body).toMatchObject({ organizations: 1, listings: { PENDING: 1 } });
    const queue = await t.http().get('/v1/admin/listings').set(ah).expect(200);
    expect(queue.body[0]).toMatchObject({ name: 'Sai Shree PG', orgName: 'Asha PGs', reviewStatus: 'PENDING' });
    const id = queue.body[0].id as string;

    await t.http().post(`/v1/admin/listings/${id}/review`).set(ah).send({ status: 'REJECTED', note: 'Add photos' }).expect(201);
    const mine = await t.http().get(`/v1/properties/${owner.propertyId}/listing`).set(h).expect(200);
    expect(mine.body).toMatchObject({ reviewStatus: 'REJECTED', reviewNote: 'Add photos' });
    // Publishing again sends it back for review.
    expect((await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing).expect(200)).body.reviewStatus).toBe('PENDING');

    await t.http().post(`/v1/admin/listings/${id}/review`).set(ah).send({ status: 'APPROVED', verified: true }).expect(201);
    const pub = await t.http().get('/v1/public/listings?city=Kota').expect(200);
    expect(pub.body.items[0]).toMatchObject({ slug: 'sai-shree-pg-kota', verified: true });
    // Owner edits after approval keep it live.
    await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send({ ...listing, headline: 'New headline' }).expect(200);
    expect((await t.http().get('/v1/public/listings/sai-shree-pg-kota').expect(200)).body.headline).toBe('New headline');

    await t.http().post(`/v1/admin/listings/${id}/review`).set(ah).send({ status: 'SUSPENDED', note: 'Fake photos' }).expect(201);
    await t.http().get('/v1/public/listings/sai-shree-pg-kota').expect(404);
    // The owner cannot lift a suspension by publishing again.
    expect((await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing).expect(200)).body.reviewStatus).toBe('SUSPENDED');

    // The decision shows in the owner's activity log.
    const log = await t.prisma.asSystem((tx) => tx.auditLog.findMany({ where: { orgId: owner.orgId, action: 'listing.review' } }));
    expect(log.map((l) => (l.after as { reviewStatus: string }).reviewStatus).sort()).toEqual(['APPROVED', 'REJECTED', 'SUSPENDED']);
  });
});
