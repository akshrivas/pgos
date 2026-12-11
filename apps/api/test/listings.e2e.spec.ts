import { rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { approveListings, bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** Customer website: listings with live vacancy, search, enquiries. */
describe('Public listings and enquiries', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const listing = (extra: Record<string, unknown> = {}) => ({
    published: true,
    locality: 'Coral Park',
    headline: 'Quiet rooms near Allen',
    description: 'Clean rooms with study tables, home-style food and a warden on every floor. Ten minutes walk to the coaching centres.',
    food: 'VEG',
    amenities: ['WIFI', 'FOOD', 'CCTV'],
    nearby: ['Allen Samarth – 400 m'],
    contactPhone: '9876500001',
    ...extra,
  });

  async function setup(phone = '9876543210', city = 'Kota', name = 'Sai Shree PG') {
    const owner = await signUpOwner(t, phone, {
      property: { name, genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city },
      rooms: [
        { from: '101', to: '102', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000), amenities: ['AC'] },
        { from: '201', to: '201', sharing: 3, billingMode: 'BED', rentPaise: rupees(6000) },
      ],
    });
    return { owner, h: bearer(owner.token) };
  }

  it('an owner publishes a listing; search and detail show live vacancy and rent', async () => {
    const { owner, h } = await setup();
    const draft = await t.http().get(`/v1/properties/${owner.propertyId}/listing`).set(h).expect(200);
    expect(draft.body).toMatchObject({ exists: false, slug: 'sai-shree-pg-kota', published: false, summary: { vacantBeds: 7, totalBeds: 7 } });

    // Hidden until published.
    await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing({ published: false })).expect(200);
    expect((await t.http().get('/v1/public/listings?city=Kota').expect(200)).body.count).toBe(0);
    await t.http().get('/v1/public/listings/sai-shree-pg-kota').expect(404);

    const saved = await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing()).expect(200);
    expect(saved.body).toMatchObject({ exists: true, published: true, contactPhone: '+919876500001', reviewStatus: 'PENDING', verified: false });
    // Published but not yet approved by the platform: still hidden.
    expect((await t.http().get('/v1/public/listings?city=Kota').expect(200)).body.count).toBe(0);
    await approveListings(t);

    // A tenant checks in: one bed fewer, live.
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const room = grid.body.rooms[0];
    const tenant = await t.http().post('/v1/tenants').set(h).send({ name: 'Ravi Kumar', phone: '9000000001' }).expect(201);
    await t.http().post('/v1/stays').set(h).set('Idempotency-Key', randomUUID()).send({ tenantId: tenant.body.id, roomId: room.id, bedId: room.beds[0].id, checkInDate: todayIST(), rentPaise: rupees(7000) }).expect(201);

    const search = await t.http().get('/v1/public/listings?city=kota').expect(200);
    expect(search.body.count).toBe(1);
    expect(search.body.items[0]).toMatchObject({ slug: 'sai-shree-pg-kota', locality: 'Coral Park', gender: 'BOYS', food: 'VEG' });
    expect(search.body.items[0].summary).toMatchObject({ vacantBeds: 6, totalBeds: 7, minRentPaise: rupees(6000), maxRentPaise: rupees(7000), hasAc: true });
    expect(search.body.items[0].summary.options).toEqual([
      { sharing: 2, fromRentPaise: rupees(7000), vacantBeds: 3, ac: true },
      { sharing: 3, fromRentPaise: rupees(6000), vacantBeds: 3, ac: false },
    ]);
    // Tenant names never reach the public.
    expect(JSON.stringify(search.body)).not.toContain('Ravi');

    const detail = await t.http().get('/v1/public/listings/sai-shree-pg-kota').expect(200);
    expect(detail.body).toMatchObject({ name: 'Sai Shree PG', nearby: ['Allen Samarth – 400 m'] });
    expect(detail.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919876500001\?text=/);
  });

  it('filters by gender, rent, sharing, AC, food and text; ranks free beds first', async () => {
    const a = await setup('9876543210', 'Kota', 'Sai Shree PG');
    await t.http().put(`/v1/properties/${a.owner.propertyId}/listing`).set(a.h).send(listing()).expect(200);
    const b = await setup('9876543211', 'Kota', 'Shanti Girls Hostel');
    await t.prisma.asSystem((tx) => tx.property.update({ where: { id: b.owner.propertyId }, data: { genderType: 'GIRLS' } }));
    await t.http().put(`/v1/properties/${b.owner.propertyId}/listing`).set(b.h).send(listing({ locality: 'Landmark City', food: 'NONE', nearby: [] })).expect(200);
    const c = await setup('9876543212', 'Pune', 'Pune PG');
    await t.http().put(`/v1/properties/${c.owner.propertyId}/listing`).set(c.h).send(listing()).expect(200);
    await approveListings(t);

    const names = async (qs: string) => (await t.http().get(`/v1/public/listings?city=Kota${qs}`).expect(200)).body.items.map((i: { name: string }) => i.name);
    expect((await names('')).sort()).toEqual(['Sai Shree PG', 'Shanti Girls Hostel']);
    expect(await names('&gender=GIRLS')).toEqual(['Shanti Girls Hostel']);
    expect(await names('&food=true')).toEqual(['Sai Shree PG']);
    expect(await names('&q=landmark')).toEqual(['Shanti Girls Hostel']);
    expect(await names(`&maxRentPaise=${rupees(5000)}`)).toEqual([]);
    expect((await names('&sharing=3&ac=true')).length).toBe(2);
    expect(await names('&sharing=4')).toEqual([]);
    // The more complete listing ranks first when both have free beds.
    expect((await names(''))[0]).toBe('Sai Shree PG');

    const cities = await t.http().get('/v1/public/cities').expect(200);
    expect(cities.body).toEqual([{ city: 'Kota', listings: 2 }, { city: 'Pune', listings: 1 }]);
  });

  it('a student enquires; the owner sees it; a phone is limited to 3 a day per PG', async () => {
    const { owner, h } = await setup();
    await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing()).expect(200);
    await approveListings(t);
    // Consent to share the number is required (Marketplace FSD §9).
    const noConsent = await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ name: 'Amit', phone: '9123400000' }).expect(400);
    expect(JSON.stringify(noConsent.body)).toContain('CONSENT_REQUIRED');
    const res = await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ name: 'Amit', phone: '9123400000', sharing: 2, moveIn: todayIST(), message: 'For my son', consent: true }).expect(201);
    expect(res.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919876500001\?text=Hello%2C%20I%20am%20Amit/);

    const list = await t.http().get('/v1/enquiries').set(h).expect(200);
    expect(list.body[0]).toMatchObject({ name: 'Amit', phone: '+919123400000', sharing: 2, status: 'NEW', propertyName: 'Sai Shree PG' });
    await t.http().patch(`/v1/enquiries/${list.body[0].id}`).set(h).send({ status: 'CONTACTED' }).expect(200);

    await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ name: 'Amit', phone: '9123400000', consent: true }).expect(201);
    await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ name: 'Amit', phone: '9123400000', consent: true }).expect(201);
    const limited = await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ name: 'Amit', phone: '9123400000', consent: true }).expect(429);
    expect(limited.body.code).toBe('TOO_MANY_REQUESTS');
    await t.http().post('/v1/public/listings/no-such-pg/enquiries').send({ name: 'Amit', phone: '9123400001', consent: true }).expect(404);
  });

  it('only the Owner edits the listing; a Manager sees enquiries; other orgs see nothing', async () => {
    const { owner, h } = await setup();
    await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(h).send(listing()).expect(200);
    await approveListings(t);
    await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ name: 'Amit', phone: '9123400000', consent: true }).expect(201);
    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const m = bearer((await login(t, '9123456789')).accessToken);
    await t.http().put(`/v1/properties/${owner.propertyId}/listing`).set(m).send(listing()).expect(403);
    expect((await t.http().get('/v1/enquiries').set(m).expect(200)).body).toHaveLength(1);

    const other = await setup('9876543299', 'Kota', 'Sai Shree PG');
    expect((await t.http().get('/v1/enquiries').set(other.h).expect(200)).body).toHaveLength(0);
    // Same name and city: the second listing gets its own address.
    const second = await t.http().put(`/v1/properties/${other.owner.propertyId}/listing`).set(other.h).send(listing()).expect(200);
    expect(second.body.slug).toBe('sai-shree-pg-kota-2');
  });
});
