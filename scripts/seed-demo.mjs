#!/usr/bin/env node
/**
 * Seeds sample PGs with published website listings into a DEMO environment (DEMO_MODE=true on the
 * API, so the OTP comes back in the response). Never run against a real production database.
 *
 *   API_URL=https://pgos-virid.vercel.app node scripts/seed-demo.mjs
 *
 * Owner logins use fixed numbers 9000010001… so running it again skips PGs that already exist.
 */
const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

const PGS = [
  { name: 'Sai Shree Residency', gender: 'BOYS', locality: 'Coral Park', food: 'VEG', fill: 0.6,
    rooms: [{ from: '101', to: '106', sharing: 2, rent: 8500, ac: true }, { from: '201', to: '205', sharing: 3, rent: 6500 }],
    amenities: ['WIFI', 'AC', 'FOOD', 'CCTV', 'WARDEN', 'RO_WATER', 'STUDY_ROOM', 'POWER_BACKUP'],
    nearby: ['Allen Samarth – 400 m', 'Coral Park market – 2 min walk'], headline: 'Quiet AC rooms, 5 minutes walk from Allen Samarth' },
  { name: 'Shanti Girls Hostel', gender: 'GIRLS', locality: 'Landmark City', food: 'VEG', fill: 0.9,
    rooms: [{ from: '1', to: '8', sharing: 2, rent: 9000, ac: true }, { from: '9', to: '12', sharing: 1, rent: 13000, ac: true }],
    amenities: ['WIFI', 'AC', 'FOOD', 'CCTV', 'WARDEN', 'LAUNDRY', 'HOT_WATER', 'LIFT'],
    nearby: ['Allen Sangyan – 700 m', 'Lady warden on every floor'], headline: 'Safe girls hostel with lady wardens and home-style food' },
  { name: 'Shiv Krupa PG', gender: 'BOYS', locality: 'Rajeev Gandhi Nagar', food: 'VEG_NONVEG', fill: 1,
    rooms: [{ from: '11', to: '16', sharing: 3, rent: 5500 }],
    amenities: ['WIFI', 'FOOD', 'RO_WATER'], nearby: ['Motion – 1 km'], headline: 'Budget rooms near Motion' },
  { name: 'Talwandi Students Home', gender: 'COED', locality: 'Talwandi', food: 'NONE', fill: 0.2,
    rooms: [{ from: 'A1', to: 'A4', sharing: 2, rent: 7000 }],
    amenities: ['WIFI', 'PARKING'], nearby: [], headline: '' },
  { name: 'Vidya Vihar Hostel', gender: 'BOYS', locality: 'Kunhadi', food: 'VEG', fill: 0.7,
    rooms: [{ from: '101', to: '110', sharing: 2, rent: 7500 }, { from: '201', to: '204', sharing: 1, rent: 11000, ac: true }],
    amenities: ['WIFI', 'FOOD', 'LAUNDRY', 'HOUSEKEEPING', 'CCTV', 'WARDEN', 'STUDY_ROOM', 'GYM'],
    nearby: ['Resonance – 600 m', 'Kunhadi bus stop – 3 min walk'], headline: 'Big study hall, gym and meals included' },
  { name: 'Gayatri Girls PG', gender: 'GIRLS', locality: 'Indra Vihar', food: 'VEG', fill: 0.5,
    rooms: [{ from: '1', to: '6', sharing: 3, rent: 6000 }, { from: '7', to: '9', sharing: 2, rent: 8000, ac: true }],
    amenities: ['WIFI', 'FOOD', 'CCTV', 'WARDEN', 'HOT_WATER', 'RO_WATER'],
    nearby: ['Allen Sangyan – 1.2 km', 'Indra Vihar park'], headline: 'Homely PG for girls, run by a family' },
  { name: 'Kota Scholars Nest', gender: 'BOYS', locality: 'Landmark City', food: 'VEG', fill: 0.35,
    rooms: [{ from: '301', to: '312', sharing: 1, rent: 12000, ac: true }],
    amenities: ['WIFI', 'AC', 'FOOD', 'HOUSEKEEPING', 'POWER_BACKUP', 'LIFT', 'CCTV', 'STUDY_ROOM'],
    nearby: ['Allen Sangyan – 500 m'], headline: 'Single AC rooms for focused study' },
  { name: 'Mahaveer Boys Hostel', gender: 'BOYS', locality: 'Coral Park', food: 'VEG', fill: 0.8,
    rooms: [{ from: '1', to: '10', sharing: 3, rent: 5800 }],
    amenities: ['WIFI', 'FOOD', 'RO_WATER', 'WARDEN'], nearby: ['Allen Samarth – 900 m'], headline: 'Affordable rooms with three meals a day' },
];

const DESCRIPTION = (p) =>
  p.headline
    ? `${p.headline}. Clean, well-lit rooms with a study table and cupboard for every student. Filtered water, regular cleaning and a warden on duty at night. Parents get rent receipts and updates on WhatsApp.`
    : '';

let token = null;
async function call(method, path, body, idem = false) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(idem ? { 'idempotency-key': crypto.randomUUID() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

let student = 0;
for (const [i, p] of PGS.entries()) {
  const phone = String(9000010001 + i);
  token = null;
  let otp;
  for (;;) {
    try {
      otp = await call('POST', '/v1/auth/otp/send', { phone });
      break;
    } catch (e) {
      const wait = /OTP_RATE_LIMITED.*"retryAfterSeconds":(\d+)/.exec(String(e))?.[1];
      if (!wait) throw e;
      console.log(`wait  ${wait}s (OTP limit for ${phone})`);
      await new Promise((r) => setTimeout(r, (Number(wait) + 1) * 1000));
    }
  }
  if (!otp.demoCode) throw new Error('The API is not in demo mode (no demoCode). Stopping: this script is for demo environments only.');
  const session = await call('POST', '/v1/auth/otp/verify', { phone, code: otp.demoCode, deviceId: 'seed-demo' });
  token = session.accessToken;
  if (!session.needsOnboarding) {
    console.log(`skip  ${p.name} (already seeded)`);
    continue;
  }
  const on = await call('POST', '/v1/onboarding', {
    name: 'Demo Owner',
    language: 'en',
    orgName: p.name,
    property: { name: p.name, genderType: p.gender, upiId: 'demo@okaxis', address: `${p.locality}, Kota`, city: 'Kota' },
  });
  token = on.accessToken;
  const pid = on.property.id;
  for (const r of p.rooms) {
    await call('POST', `/v1/properties/${pid}/rooms/bulk`, { from: r.from, to: r.to, sharing: r.sharing, billingMode: 'BED', rentPaise: r.rent * 100, amenities: r.ac ? ['AC'] : [] });
  }
  const grid = await call('GET', `/v1/properties/${pid}/rooms`);
  const beds = grid.rooms.flatMap((room) => room.beds.map((bed) => ({ room, bed })));
  const fill = Math.round(beds.length * p.fill);
  for (let b = 0; b < fill; b++) {
    student++;
    const t = await call('POST', '/v1/tenants', { name: `Demo Student ${student}`, phone: String(8000020000 + student) });
    await call('POST', '/v1/stays', { tenantId: t.id, roomId: beds[b].room.id, bedId: beds[b].bed.id, checkInDate: today, rentPaise: beds[b].bed.bedRentPaise }, true);
  }
  await call('PUT', `/v1/properties/${pid}/listing`, {
    published: true,
    locality: p.locality,
    headline: p.headline,
    description: DESCRIPTION(p),
    food: p.food,
    amenities: p.amenities,
    nearby: p.nearby,
    rules: p.headline ? 'Gate closes at 10 pm. No visitors in rooms after 8 pm. Rent due by the 5th of each month.' : '',
    contactPhone: phone,
    photos: [],
    mapUrl: null,
  });
  console.log(`seeded ${p.name}: ${beds.length} beds, ${beds.length - fill} free (owner login ${phone})`);
}
