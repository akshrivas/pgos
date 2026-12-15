import { addDays, rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { approveListings, bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** PG ratings by verified residents: private link per stay, anonymous summary from three. */
describe('Ratings', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const ADMIN = '9000099999';
  const good = (v: number, comment = '') => ({ scores: { HYGIENE: v, FOOD: v, SAFETY: v, STUDY: v, MAINTENANCE: v, VALUE: v }, comment });

  async function setup(phone = '9876543210') {
    const owner = await signUpOwner(t, phone, {
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Kota' },
      rooms: [{ from: '101', to: '103', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }],
    });
    const h = bearer(owner.token);
    await t
      .http()
      .put(`/v1/properties/${owner.propertyId}/listing`)
      .set(h)
      .send({ published: true, food: 'VEG', contactPhone: '9876500001', description: 'Clean rooms near the coaching centres.' })
      .expect(200);
    await approveListings(t);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const beds = grid.body.rooms.flatMap((r: { id: string; beds: { id: string }[] }) => r.beds.map((b) => ({ roomId: r.id, bedId: b.id })));
    let n = 0;
    async function checkIn(daysAgo: number) {
      const bed = beds[n++];
      const tenant = await t.http().post('/v1/tenants').set(h).send({ name: `Ravi Kumar ${n}`, phone: `900000000${n}` }).expect(201);
      const stay = await t
        .http()
        .post('/v1/stays')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .send({ tenantId: tenant.body.id, ...bed, checkInDate: addDays(todayIST(), -daysAgo), rentPaise: rupees(7000) })
        .expect(201);
      return stay.body.stay.id as string;
    }
    return { owner, h, checkIn };
  }

  const tokenOf = (url: string) => url.split('/rate/')[1]!;

  it('RATING-API-1 a resident of 30+ days gets a private link and rates; the PG shows it from three reviews', async () => {
    const { owner, h, checkIn } = await setup();

    // Too soon: a stay of 10 days cannot be asked yet.
    const fresh = await checkIn(10);
    const soon = await t.http().post(`/v1/stays/${fresh}/rating-invite`).set(h).expect(409);
    expect(soon.body.code).toBe('RATING_TOO_SOON');

    const s1 = await checkIn(40);
    const inv = await t.http().post(`/v1/stays/${s1}/rating-invite`).set(h).expect(201);
    expect(inv.body.url).toMatch(/\/rate\/[\w-]{20,}$/);
    expect(inv.body.text).toContain(inv.body.url);
    expect(inv.body.text).toContain('Sai Shree PG');
    expect(inv.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919000000002\?text=/);
    // Asking again returns the same link.
    const again = await t.http().post(`/v1/stays/${s1}/rating-invite`).set(h).expect(201);
    expect(again.body.url).toBe(inv.body.url);

    const token = tokenOf(inv.body.url);
    const page = await t.http().get(`/v1/public/ratings/${token}`).expect(200);
    expect(page.body).toMatchObject({ propertyName: 'Sai Shree PG', firstName: 'Ravi', food: 'VEG', submitted: false, scores: null });
    await t.http().get('/v1/public/ratings/not-a-real-token-at-all-xx').expect(404);
    await t.http().put(`/v1/public/ratings/${token}`).send({ scores: { HYGIENE: 6, SAFETY: 4, STUDY: 4, MAINTENANCE: 4, VALUE: 4 } }).expect(400);
    await t.http().put(`/v1/public/ratings/${token}`).send(good(5, 'Very clean, good food')).expect(200);
    expect((await t.http().get(`/v1/public/ratings/${token}`).expect(200)).body).toMatchObject({ submitted: true, scores: { HYGIENE: 5 }, comment: 'Very clean, good food' });

    // One rating: nothing public, and the owner sees only the counts.
    const slug = 'sai-shree-pg-kota';
    expect((await t.http().get(`/v1/public/listings/${slug}`).expect(200)).body.ratings).toBeNull();
    let mine = await t.http().get('/v1/ratings').set(h).expect(200);
    expect(mine.body[0]).toMatchObject({ invited: 1, received: 1, summary: null, reviews: [] });

    // Two more residents rate (one changes their mind later).
    for (const v of [4, 3]) {
      const s = await checkIn(60);
      const i = await t.http().post(`/v1/stays/${s}/rating-invite`).set(h).expect(201);
      await t.http().put(`/v1/public/ratings/${tokenOf(i.body.url)}`).send(good(v)).expect(200);
      if (v === 3) await t.http().put(`/v1/public/ratings/${tokenOf(i.body.url)}`).send({ ...good(3), scores: { ...good(3).scores, FOOD: null } }).expect(200);
    }

    const detail = await t.http().get(`/v1/public/listings/${slug}`).expect(200);
    expect(detail.body.ratings).toMatchObject({ count: 3, average: 4, categories: { HYGIENE: 4, FOOD: 4.5 } });
    expect(detail.body.ratings.reviews).toHaveLength(3);
    // Anonymous: no names, phones or stay ids anywhere in the public payload.
    expect(JSON.stringify(detail.body.ratings)).not.toMatch(/Ravi|9000000|stay/i);
    const search = await t.http().get('/v1/public/listings?city=Kota').expect(200);
    expect(search.body.items[0].rating).toEqual({ average: 4, count: 3 });

    // Owner replies to the top review; the reply is public.
    mine = await t.http().get('/v1/ratings').set(h).expect(200);
    expect(mine.body[0].summary.count).toBe(3);
    const review = mine.body[0].reviews.find((r: { comment: string }) => r.comment === 'Very clean, good food');
    await t.http().put(`/v1/ratings/${review.id}/reply`).set(h).send({ reply: 'Thank you, Ravi!' }).expect(200);
    const replied = await t.http().get(`/v1/public/listings/${slug}`).expect(200);
    expect(replied.body.ratings.reviews.find((r: { id: string }) => r.id === review.id).ownerReply).toBe('Thank you, Ravi!');

    // Admin hides it (note required): two visible reviews left, so nothing is public again.
    const ah = bearer((await login(t, ADMIN)).accessToken);
    const queue = await t.http().get('/v1/admin/ratings').set(ah).expect(200);
    expect(queue.body).toHaveLength(1);
    await t.http().post(`/v1/admin/ratings/${review.id}/hide`).set(ah).send({ note: '' }).expect(400);
    await t.http().post(`/v1/admin/ratings/${review.id}/hide`).set(ah).send({ note: 'Personal details' }).expect(201);
    expect((await t.http().get(`/v1/public/listings/${slug}`).expect(200)).body.ratings).toBeNull();
    await t.http().post(`/v1/admin/ratings/${review.id}/show`).set(ah).expect(201);
    expect((await t.http().get(`/v1/public/listings/${slug}`).expect(200)).body.ratings.count).toBe(3);
    // An owner is not an admin.
    await t.http().get('/v1/admin/ratings').set(h).expect(403);

    // The owner's activity log records the invite and the submission.
    const actions = await t.prisma.asSystem((tx) => tx.auditLog.findMany({ where: { orgId: owner.orgId, entity: 'property_ratings' }, select: { action: true } }));
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['rating.invite', 'rating.submit', 'rating.update', 'rating.reply', 'rating.hide', 'rating.show']));
  });

  it('RATING-API-2 another business cannot ask for or read ratings of this PG', async () => {
    const { checkIn } = await setup();
    const stay = await checkIn(40);
    const other = await signUpOwner(t, '9876543299');
    const oh = bearer(other.token);
    await t.http().post(`/v1/stays/${stay}/rating-invite`).set(oh).expect(404);
    const theirs = await t.http().get('/v1/ratings').set(oh).expect(200);
    expect(theirs.body).toHaveLength(1);
    expect(theirs.body[0]).toMatchObject({ invited: 0, received: 0 });
  });
});
