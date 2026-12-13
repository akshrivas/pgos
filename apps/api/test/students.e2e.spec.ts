import { rupees } from '@pgos/shared';
import { ApiError } from '../src/common/api-error';
import { GOOGLE_VERIFIER, type GoogleIdentity, type GoogleVerifier } from '../src/students/google-verifier';
import { approveListings, bearer, createTestApp, resetDb, signUpOwner, type TestApp } from './helpers';

/** Stands in for Google: a token "google:<sub>" is valid, anything else is refused. */
class FakeGoogle implements GoogleVerifier {
  enabled = true;
  async verify(idToken: string): Promise<GoogleIdentity> {
    const m = /^google:(\w+)-padding-for-length$/.exec(idToken);
    if (!m) throw new ApiError('GOOGLE_TOKEN_INVALID');
    return { sub: m[1]!, email: `${m[1]}@gmail.com`, emailVerified: true, name: 'Riya Sharma', picture: 'https://lh3.googleusercontent.com/a/x' };
  }
}
const idToken = (sub: string) => `google:${sub}-padding-for-length`;

/** Student accounts on the website: Google sign-in, profile, enquiries linked to the student. */
describe('Student accounts (website)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp((b) => b.overrideProvider(GOOGLE_VERIFIER).useValue(new FakeGoogle()));
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const st = (token: string) => ({ 'x-student-token': token });

  it('STUDENT-1: signs in with Google, completes the profile, and signs out', async () => {
    expect((await t.http().get('/v1/public/students/options').expect(200)).body).toEqual({ google: true, demo: false });

    await t.http().post('/v1/public/students/google').send({ idToken: idToken('g1') }).expect(400); // consent required
    await t.http().post('/v1/public/students/google').send({ idToken: 'forged-token-that-google-rejects', consent: true }).expect(401);

    const first = await t.http().post('/v1/public/students/google').send({ idToken: idToken('g1'), consent: true }).expect(200);
    expect(first.body.student).toMatchObject({ name: 'Riya Sharma', email: 'g1@gmail.com', provider: 'GOOGLE', phone: null, needsProfile: true });
    const token = first.body.token as string;

    await t.http().get('/v1/public/students/me').expect(401);
    await t.http().get('/v1/public/students/me').set(st('not-a-real-session-token-at-all')).expect(401);
    expect((await t.http().get('/v1/public/students/me').set(st(token)).expect(200)).body.id).toBe(first.body.student.id);

    await t.http().put('/v1/public/students/me').set(st(token)).send({ name: 'Riya', phone: '12345' }).expect(400);
    const saved = await t
      .http()
      .put('/v1/public/students/me')
      .set(st(token))
      .send({ name: 'Riya S', phone: '98290 11111', exam: 'NEET', coaching: 'Allen', city: 'Jaipur', targetYear: 2027 })
      .expect(200);
    expect(saved.body).toMatchObject({ name: 'Riya S', phone: '+919829011111', exam: 'NEET', coaching: 'Allen', targetYear: 2027, needsProfile: false });

    // Signing in again finds the same student and keeps the typed name.
    const again = await t.http().post('/v1/public/students/google').send({ idToken: idToken('g1'), consent: true }).expect(200);
    expect(again.body.student).toMatchObject({ id: first.body.student.id, name: 'Riya S', needsProfile: false });
    expect(await t.prisma.asSystem((tx) => tx.student.count())).toBe(1);

    await t.http().post('/v1/public/students/logout').set(st(token)).expect(200);
    await t.http().get('/v1/public/students/me').set(st(token)).expect(401);
    await t.http().get('/v1/public/students/me').set(st(again.body.token)).expect(200); // other device still signed in

    // Demo sign-in is off outside DEMO_MODE.
    await t.http().post('/v1/public/students/demo').send({ name: 'Demo', consent: true }).expect(503);
  });

  it('STUDENT-2: enquiries sent while signed in are linked and listed; anonymous ones still work', async () => {
    const owner = await signUpOwner(t, '9876543210', {
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Kota' },
      rooms: [{ from: '101', to: '101', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }],
    });
    await t
      .http()
      .put(`/v1/properties/${owner.propertyId}/listing`)
      .set(bearer(owner.token))
      .send({ published: true, locality: 'Coral Park', headline: 'Quiet rooms near Allen', description: 'Clean rooms with study tables, home-style food and a warden on every floor. Ten minutes walk.', food: 'VEG', amenities: ['WIFI'], nearby: [], contactPhone: '9876500001' })
      .expect(200);
    await approveListings(t);

    const { token } = (await t.http().post('/v1/public/students/google').send({ idToken: idToken('g2'), consent: true }).expect(200)).body;
    const ask = { name: 'Riya', phone: '9829011111', sharing: 2, consent: true };
    await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').set(st(token)).send(ask).expect(201);
    await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').send({ ...ask, phone: '9829022222' }).expect(201);
    // A stale token does not block the enquiry; it is just not linked.
    await t.http().post('/v1/public/listings/sai-shree-pg-kota/enquiries').set(st('expired-or-unknown-token-value')).send({ ...ask, phone: '9829033333' }).expect(201);

    const mine = await t.http().get('/v1/public/students/me/enquiries').set(st(token)).expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0]).toMatchObject({ kind: 'PG', name: 'Sai Shree PG', slug: 'sai-shree-pg-kota', status: 'NEW', sharing: 2 });

    // The owner still sees all three in the app.
    expect((await t.http().get('/v1/enquiries').set(bearer(owner.token)).expect(200)).body).toHaveLength(3);
  });
});
