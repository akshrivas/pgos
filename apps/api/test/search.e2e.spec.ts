import { rupees } from '@pgos/shared';
import { approveListings, createTestApp, resetDb, signUpOwner, type TestApp } from './helpers';

/** Website search: text search, filters and sort orders for PGs and service partners. */
describe('Search, filters and sorting', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function pg(phone: string, name: string, rent: number, rooms: number, extra: Record<string, unknown>) {
    const owner = await signUpOwner(t, phone, {
      property: { name, genderType: 'BOYS', upiId: 'owner@okaxis', address: 'Main Road', city: 'Kota' },
      rooms: [{ from: '101', to: String(100 + rooms), sharing: 2, billingMode: 'BED', rentPaise: rupees(rent) }],
    });
    await t
      .http()
      .put(`/v1/properties/${owner.propertyId}/listing`)
      .set({ Authorization: `Bearer ${owner.token}` })
      .send({ published: true, contactPhone: phone, food: 'NONE', ...extra })
      .expect(200);
    return owner;
  }

  const names = (body: { items: { name?: string; businessName?: string }[] }) => body.items.map((i) => i.name ?? i.businessName);

  it('SEARCH-1 PGs: words match anywhere, filters combine, every sort order works', async () => {
    await pg('9800000001', 'Shanti Boys PG', 9000, 1, { locality: 'Coral Park', nearby: ['Allen Samyak – 500 m'], amenities: ['WIFI', 'LAUNDRY'] });
    await pg('9800000002', 'Gurukul Residency', 6000, 3, { locality: 'Landmark City', amenities: ['WIFI'], food: 'VEG' });
    const c = await pg('9800000003', 'Saraswati Hostel', 7500, 2, { locality: 'Coral Park', nearby: ['Resonance – 1 km'] });
    await approveListings(t);
    await t.prisma.asSystem((tx) => tx.propertyListing.updateMany({ where: { propertyId: c.propertyId }, data: { verifiedAt: new Date() } }));
    const get = async (qs: string) => (await t.http().get(`/v1/public/listings?city=Kota${qs}`).expect(200)).body;

    // Text search: every word must match, in any field, any case.
    expect(names(await get('&q=coral'))).toEqual(expect.arrayContaining(['Shanti Boys PG', 'Saraswati Hostel']));
    expect(names(await get('&q=CORAL%20allen'))).toEqual(['Shanti Boys PG']);
    expect(names(await get('&q=gurukul'))).toEqual(['Gurukul Residency']);
    expect((await get('&q=coral%20gurukul')).count).toBe(0);

    // Sorts.
    expect(names(await get('&sort=RENT_ASC'))).toEqual(['Gurukul Residency', 'Saraswati Hostel', 'Shanti Boys PG']);
    expect(names(await get('&sort=RENT_DESC'))).toEqual(['Shanti Boys PG', 'Saraswati Hostel', 'Gurukul Residency']);
    expect(names(await get('&sort=FREE_BEDS'))).toEqual(['Gurukul Residency', 'Saraswati Hostel', 'Shanti Boys PG']);
    await t.http().get('/v1/public/listings?city=Kota&sort=CHEAPEST').expect(400);

    // Filters.
    expect(names(await get('&amenities=WIFI,LAUNDRY'))).toEqual(['Shanti Boys PG']);
    expect(names(await get('&amenities=food'))).toEqual(['Gurukul Residency']);
    await t.http().get('/v1/public/listings?city=Kota&amenities=POOL').expect(400);
    expect(names(await get('&verified=true'))).toEqual(['Saraswati Hostel']);
    expect(names(await get('&maxRentPaise=800000&sort=RENT_DESC'))).toEqual(['Saraswati Hostel', 'Gurukul Residency']);
    // No PG has three ratings yet, so a rating filter leaves nothing and the rating sort keeps all.
    expect((await get('&minRating=4')).count).toBe(0);
    expect((await get('&sort=RATING')).count).toBe(3);
  });

  it('SEARCH-2 services: text search, verified/open filters, price and newest sorts', async () => {
    const apply = (phone: string, businessName: string, category: string, price: number | null, extra: Record<string, unknown> = {}) =>
      t
        .http()
        .post('/v1/public/partners/apply')
        .send({ businessName, contactName: 'Owner', phone, category, city: 'Kota', locality: 'Indra Vihar', description: 'Home-style food.', priceFromPaise: price === null ? null : rupees(price), priceUnit: 'MONTH', consent: true, ...extra })
        .expect(201);
    await apply('9811100001', 'Maa Annapurna Mess', 'MESS', 3200);
    await apply('9811100002', 'Rajasthani Rasoi', 'MESS', 2800, { locality: 'Talwandi' });
    await apply('9811100003', 'Ghar Ka Khana', 'MESS', null);
    await apply('9811100004', 'Quick Wash', 'LAUNDRY', 500);
    await t.prisma.asSystem(async (tx) => {
      await tx.partner.updateMany({ data: { status: 'APPROVED' } });
      await tx.partner.updateMany({ where: { businessName: 'Rajasthani Rasoi' }, data: { available: false } });
      await tx.partner.updateMany({ where: { businessName: 'Maa Annapurna Mess' }, data: { verifiedAt: new Date() } });
      // Created one after another: make "newest" unambiguous.
      await tx.partner.updateMany({ where: { businessName: 'Ghar Ka Khana' }, data: { createdAt: new Date(Date.now() + 60_000) } });
    });
    const get = async (qs: string) => (await t.http().get(`/v1/public/partners?city=Kota${qs}`).expect(200)).body;

    expect(names(await get('&category=MESS&sort=PRICE_ASC'))).toEqual(['Rajasthani Rasoi', 'Maa Annapurna Mess', 'Ghar Ka Khana']);
    expect(names(await get('&category=MESS&sort=PRICE_DESC'))).toEqual(['Maa Annapurna Mess', 'Rajasthani Rasoi', 'Ghar Ka Khana']);
    expect(names(await get('&category=MESS&sort=NEWEST'))[0]).toBe('Ghar Ka Khana');
    expect(names(await get('&category=MESS&available=true'))).not.toContain('Rajasthani Rasoi');
    expect(names(await get('&verified=true'))).toEqual(['Maa Annapurna Mess']);
    expect(names(await get('&q=talwandi'))).toEqual(['Rajasthani Rasoi']);
    expect(names(await get('&q=maa%20mess'))).toEqual(['Maa Annapurna Mess']);
    expect((await get('&category=LAUNDRY')).count).toBe(1);
    await t.http().get('/v1/public/partners?city=Kota&sort=BEST').expect(400);
  });
});
