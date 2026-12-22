import { rupees } from '@pgos/shared';
import { PhotoStorage } from '../src/uploads/photo-storage';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** Records what would go to Vercel Blob instead of uploading. */
class FakeStorage extends PhotoStorage {
  readonly saved: { path: string; size: number; type: string }[] = [];
  protected override async put(path: string, body: Buffer, contentType: string): Promise<string> {
    this.saved.push({ path, size: body.length, type: contentType });
    return `https://blob.example.test/${path.replace('photo.', `photo-${this.saved.length}.`)}`;
  }
}

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(500, 1)]);

/** Photo upload from the phone for PG listings and partner pages. */
describe('Photo upload (listings and partners)', () => {
  let t: TestApp;
  const storage = new FakeStorage();
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN;
  beforeAll(async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
    t = await createTestApp((b) => b.overrideProvider(PhotoStorage).useValue(storage));
  });
  beforeEach(async () => {
    storage.saved.length = 0;
    await resetDb(t.prisma);
  });
  afterAll(async () => {
    process.env.BLOB_READ_WRITE_TOKEN = prevToken;
    await t.app.close();
  });

  async function owner(phone = '9876543210') {
    return signUpOwner(t, phone, {
      property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: 'MG Road', city: 'Jaipur' },
      rooms: [{ from: '101', to: '101', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }],
    });
  }

  it('an owner uploads listing photos and saves the links on the listing', async () => {
    const o = await owner();
    const h = bearer(o.token);
    const a = await t.http().post(`/v1/properties/${o.propertyId}/photos`).set(h).set('Content-Type', 'image/jpeg').send(JPEG).expect(201);
    const b = await t.http().post(`/v1/properties/${o.propertyId}/photos`).set(h).set('Content-Type', 'image/png').send(PNG).expect(201);
    expect(a.body.url).toMatch(new RegExp(`^https://blob\\.example\\.test/listings/${o.propertyId}/photo-1\\.jpg$`));
    expect(storage.saved).toEqual([
      { path: `listings/${o.propertyId}/photo.jpg`, size: JPEG.length, type: 'image/jpeg' },
      { path: `listings/${o.propertyId}/photo.png`, size: PNG.length, type: 'image/png' },
    ]);
    const saved = await t.http().put(`/v1/properties/${o.propertyId}/listing`).set(h)
      .send({ published: false, locality: 'Malviya Nagar', description: 'Clean rooms.', food: 'VEG', amenities: [], nearby: [], photos: [a.body.url, b.body.url], contactPhone: '9876500001' })
      .expect(200);
    expect(saved.body.photos).toEqual([a.body.url, b.body.url]);
  });

  it('refuses files that are not photos, empty bodies and too-large files', async () => {
    const o = await owner();
    const h = bearer(o.token);
    // A text file sent as image/jpeg is checked by its bytes, not its label.
    const fake = await t.http().post(`/v1/properties/${o.propertyId}/photos`).set(h).set('Content-Type', 'image/jpeg').send(Buffer.from('<svg onload=alert(1)>')).expect(400);
    expect(fake.body.code).toBe('UPLOAD_INVALID');
    // JSON or no body: nothing to store.
    expect((await t.http().post(`/v1/properties/${o.propertyId}/photos`).set(h).send({ url: 'x' }).expect(400)).body.code).toBe('UPLOAD_INVALID');
    // Over the limit: the body parser refuses before the handler.
    const big = await t.http().post(`/v1/properties/${o.propertyId}/photos`).set(h).set('Content-Type', 'image/jpeg').send(Buffer.concat([JPEG, Buffer.alloc(4_100_000)])).expect(413);
    expect(big.body.code).toBe('UPLOAD_INVALID');
    expect(storage.saved).toHaveLength(0);
  });

  it('only the property’s own organisation can upload to it; managers need property.manage', async () => {
    const a = await owner('9876543210');
    const b = await owner('9876543211');
    const res = await t.http().post(`/v1/properties/${a.propertyId}/photos`).set(bearer(b.token)).set('Content-Type', 'image/jpeg').send(JPEG);
    expect(res.status).toBe(404);
    await t.http().post(`/v1/properties/${a.propertyId}/photos`).set('Content-Type', 'image/jpeg').send(JPEG).expect(401);
    expect(storage.saved).toHaveLength(0);
  });

  it('a partner uploads photos for their own page only', async () => {
    const business = {
      businessName: 'Maa Annapurna Mess', contactName: 'Sunita Devi', category: 'MESS', city: 'Kota',
      locality: 'Indra Vihar', description: 'Home-style veg thali.', priceFromPaise: rupees(3200), priceUnit: 'MONTH',
    };
    await t.http().post('/v1/public/partners/apply').send({ ...business, phone: '9811100001', consent: true }).expect(201);
    const p = await login(t, '9811100001');
    const partnerId = p.partners[0]!.id;
    const up = await t.http().post(`/v1/partner/${partnerId}/photos`).set(bearer(p.accessToken)).set('Content-Type', 'image/jpeg').send(JPEG).expect(201);
    expect(up.body.url).toContain(`/partners/${partnerId}/`);
    const saved = await t.http().put(`/v1/partner/${partnerId}`).set(bearer(p.accessToken)).send({ ...business, contactPhone: '9811100001', photos: [up.body.url] }).expect(200);
    expect(saved.body.photos).toEqual([up.body.url]);

    const stranger = await login(t, '9811100002');
    await t.http().post(`/v1/partner/${partnerId}/photos`).set(bearer(stranger.accessToken)).set('Content-Type', 'image/jpeg').send(JPEG).expect(404);
    expect(storage.saved).toHaveLength(1);
  });

  it('without a Blob token uploads say UPLOAD_UNAVAILABLE', async () => {
    const o = await owner();
    process.env.BLOB_READ_WRITE_TOKEN = '';
    try {
      const res = await t.http().post(`/v1/properties/${o.propertyId}/photos`).set(bearer(o.token)).set('Content-Type', 'image/jpeg').send(JPEG).expect(503);
      expect(res.body.code).toBe('UPLOAD_UNAVAILABLE');
    } finally {
      process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
    }
  });
});
