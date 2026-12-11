#!/usr/bin/env node
/**
 * Seeds sample PGs with published website listings into a DEMO environment (DEMO_MODE=true on the
 * API, so the OTP comes back in the response). Never run against a real production database.
 *
 *   API_URL=https://pgos-virid.vercel.app node scripts/seed-demo.mjs
 *
 * Owner logins use fixed numbers 9000010001… so running it again skips PGs that already exist.
 * Partners (mess, tiffin, laundry…) log in with 9000020001…; the demo platform admin is 9000019999
 * (set PLATFORM_ADMIN_PHONES=9000019999 on the demo API), which approves what this script creates.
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

/** Demo OTP login; sets the bearer token. Refuses to run against a non-demo API. */
async function loginAs(phone) {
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
  return session;
}

let student = 0;
for (const [i, p] of PGS.entries()) {
  const phone = String(9000010001 + i);
  const session = await loginAs(phone);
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

// ── Partners: student services around the PGs ────────────────────────────
const PARTNERS = [
  { businessName: 'Maa Annapurna Mess', contactName: 'Sunita Devi', category: 'MESS', locality: 'Indra Vihar', price: 3200, unit: 'MONTH', verified: true,
    headline: 'Ghar jaisa veg khana, two meals a day', timings: 'Lunch 12–2:30, dinner 7:30–10', offerings: ['2 meals a day – ₹3,200/month', 'Sunday special thali', 'Single meal – ₹80'] },
  { businessName: 'Rajasthani Rasoi Tiffin', contactName: 'Mahesh Joshi', category: 'TIFFIN', locality: 'Talwandi', price: 2800, unit: 'MONTH',
    headline: 'Hot tiffin delivered to your PG gate', timings: 'Delivery 1 pm and 8 pm', offerings: ['Lunch + dinner – ₹2,800/month', 'Dinner only – ₹1,600/month'] },
  { businessName: 'Ghar Ka Khana Tiffin Service', contactName: 'Rekha Sharma', category: 'TIFFIN', locality: 'Landmark City', price: 3000, unit: 'MONTH', verified: true,
    headline: 'Less oil, less spice, made by a family', timings: 'Delivery 12:30 pm and 8:30 pm', offerings: ['Lunch + dinner – ₹3,000/month', 'Jain food on request'] },
  { businessName: 'Sharma Bhojnalaya', contactName: 'Ramesh Sharma', category: 'MESS', locality: 'Rajeev Gandhi Nagar', price: 90, unit: 'MEAL', available: false,
    headline: 'Unlimited thali near Motion', timings: '11 am – 3 pm, 7 pm – 10:30 pm', offerings: ['Unlimited thali – ₹90', 'Monthly pass – ₹3,400'] },
  { businessName: 'Saaf Kapde Laundry', contactName: 'Imran Khan', category: 'LAUNDRY', locality: 'Coral Park', price: 60, unit: 'KG', verified: true,
    headline: 'Pickup from your PG, back in 48 hours', timings: 'Pickup 8–10 am daily', offerings: ['Wash and fold – ₹60/kg', 'Iron – ₹10/piece', 'Monthly 20 kg – ₹999'] },
  { businessName: 'Fresh Fold Laundry', contactName: 'Pooja Verma', category: 'LAUNDRY', locality: 'Landmark City', price: 499, unit: 'MONTH',
    headline: 'Monthly laundry plan for students', timings: 'Pickup Mon, Wed, Fri', offerings: ['12 kg a month – ₹499', '25 kg a month – ₹899'] },
  { businessName: 'StudyHub Library', contactName: 'Ankit Jain', category: 'LIBRARY', locality: 'Vigyan Nagar', price: 1200, unit: 'MONTH', verified: true,
    headline: 'Silent AC library, open 6 am to midnight', timings: '6 am – 12 midnight, all days', offerings: ['Reserved desk – ₹1,200/month', 'Open seat – ₹800/month', 'Wi-Fi, lockers, RO water'] },
  { businessName: 'Shanti Self-Study Centre', contactName: 'Neha Gupta', category: 'LIBRARY', locality: 'Talwandi', price: 900, unit: 'MONTH',
    headline: 'Girls-only study hall with CCTV', timings: '7 am – 10 pm', offerings: ['Desk with lamp – ₹900/month'] },
  { businessName: 'Jal Seva RO Water', contactName: 'Suresh Meena', category: 'ESSENTIALS', locality: 'Indra Vihar', price: 30, unit: 'ITEM',
    headline: '20-litre RO water cans delivered to your room', timings: '7 am – 8 pm', offerings: ['20 L can – ₹30', 'Monthly 15 cans – ₹399'] },
  { businessName: 'Kota Student Rides', contactName: 'Vikram Singh', category: 'TRANSPORT', locality: 'Kunhadi', price: 1500, unit: 'MONTH', pending: true,
    headline: 'Monthly e-rickshaw to Allen and Resonance', timings: 'Morning and evening batches', offerings: ['Monthly pass – ₹1,500'] },
];

for (const [i, p] of PARTNERS.entries()) {
  const phone = String(9000020001 + i);
  const session = await loginAs(phone);
  if (session.partners?.length) {
    console.log(`skip  ${p.businessName} (already applied)`);
    continue;
  }
  await call('POST', '/v1/public/partners/apply', {
    businessName: p.businessName, contactName: p.contactName, phone, category: p.category, city: 'Kota', locality: p.locality,
    description: `${p.headline}. ${p.offerings.join('. ')}.`, priceFromPaise: p.price * 100, priceUnit: p.unit, consent: true,
  });
  const id = (await call('GET', '/v1/partner'))[0].id;
  await call('PUT', `/v1/partner/${id}`, {
    businessName: p.businessName, contactName: p.contactName, category: p.category, city: 'Kota', locality: p.locality, headline: p.headline,
    description: `${p.headline}. Run by ${p.contactName} for students in ${p.locality} and nearby. Call or WhatsApp to start.`,
    priceFromPaise: p.price * 100, priceUnit: p.unit, timings: p.timings, offerings: p.offerings, photos: [], mapUrl: null, contactPhone: phone,
    available: p.available ?? true,
  });
  console.log(`applied ${p.businessName} (partner login ${phone})`);
}

// ── Platform admin approves what the demo needs live ──────────────────────
const admin = await loginAs('9000019999');
if (!admin.isPlatformAdmin) {
  console.log('note  9000019999 is not a platform admin on this API (set PLATFORM_ADMIN_PHONES); new items stay in review.');
} else {
  const keepPending = new Set(PARTNERS.filter((p) => p.pending).map((p) => p.businessName));
  const verified = new Set(PARTNERS.filter((p) => p.verified).map((p) => p.businessName));
  for (const p of await call('GET', '/v1/admin/partners?status=PENDING')) {
    if (keepPending.has(p.businessName)) continue;
    await call('POST', `/v1/admin/partners/${p.id}/review`, { status: 'APPROVED', verified: verified.has(p.businessName) });
    console.log(`approved ${p.businessName}`);
  }
  const verifiedPgs = new Set(['Sai Shree Residency', 'Shanti Girls Hostel', 'Vidya Vihar Hostel']);
  for (const l of await call('GET', '/v1/admin/listings?status=PENDING')) {
    await call('POST', `/v1/admin/listings/${l.id}/review`, { status: 'APPROVED', verified: verifiedPgs.has(l.name) });
    console.log(`approved ${l.name}`);
  }
  for (const l of await call('GET', '/v1/admin/listings?status=APPROVED')) {
    if (verifiedPgs.has(l.name) && !l.verified) await call('POST', `/v1/admin/listings/${l.id}/review`, { status: 'APPROVED', verified: true });
  }
}

// ── Mess Manager (MS-1..MS-4): plans, members and payments for the demo mess and tiffin ──
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const MESS = [
  { phone: '9000020001', upiId: 'maaannapurna@upi',
    plans: [{ name: 'Lunch + Dinner', kind: 'MONTHLY', price: 3200, meals: ['LUNCH', 'DINNER'] }, { name: 'Dinner only', kind: 'MONTHLY', price: 1800, meals: ['DINNER'] },
      { name: '30-meal card', kind: 'PACK', price: 2550, meals: ['LUNCH', 'DINNER'], mealCount: 30 }],
    members: [
      ['Aman Verma', 0, -20, 3200, 'Sai Shree Residency, room 104', 'Rakesh Verma'], ['Rohit Meena', 0, -12, 1500], ['Kunal Jain', 0, -3, 0, 'Vidya Vihar Hostel'],
      ['Priya Singh', 1, -8, 1800, 'Gayatri Girls PG'], ['Saurabh Yadav', 0, -25, 0, '', 'Mahendra Yadav'], ['Ishaan Gupta', 2, -6, 2550],
      ['Neha Kumari', 1, -15, 0], ['Arjun Rathore', 0, 0, 3200], ['Vivek Sharma', 2, -2, 0], ['Deepak Choudhary', 0, -18, 3200],
    ],
    menu: { LUNCH: 'Dal tadka, jeera rice, aloo gobhi, 4 roti, salad', DINNER: 'Rajma, rice, bhindi, 4 roti, kheer' } },
  { phone: '9000020002', upiId: 'rajrasoi@upi',
    plans: [{ name: 'Tiffin lunch + dinner', kind: 'MONTHLY', price: 2800, meals: ['LUNCH', 'DINNER'] }, { name: 'Dinner tiffin', kind: 'MONTHLY', price: 1600, meals: ['DINNER'] }],
    members: [['Harsh Agarwal', 0, -10, 2800, 'Talwandi, Shiv PG room 12'], ['Tanvi Bansal', 1, -5, 0, 'Shanti Girls Hostel'], ['Mohit Saini', 0, -1, 1000, 'Coral Park, Sai Shree 201']],
    menu: { LUNCH: 'Dal, sabzi, 5 roti, rice', DINNER: 'Paneer sabzi, dal, 5 roti' } },
];
for (const m of MESS) {
  const session = await loginAs(m.phone);
  const pid = session.partners?.[0]?.id;
  if (!pid) continue;
  if ((await call('GET', `/v1/mess/${pid}/plans`)).length) {
    console.log(`skip  mess data for ${m.phone} (plans exist)`);
    continue;
  }
  const plans = [];
  for (const p of m.plans) plans.push(await call('POST', `/v1/mess/${pid}/plans`, { name: p.name, kind: p.kind, pricePaise: p.price * 100, meals: p.meals, mealCount: p.mealCount ?? null }));
  await call('PUT', `/v1/mess/${pid}/settings`, { upiId: m.upiId });
  for (const [i, [name, plan, startIn, paid, address = '', guardianName = '']] of m.members.entries()) {
    const phone = `98${m.phone.slice(-2)}0${String(10000 + i).slice(1)}0`.slice(0, 10);
    const member = await call('POST', `/v1/mess/${pid}/members`, {
      name, phone, address, guardianName, guardianPhone: guardianName ? `97${phone.slice(2)}` : '', planId: plans[plan].id, startDate: addDays(today, startIn), pricePaise: null,
    }, true);
    if (paid) await call('POST', `/v1/mess/${pid}/payments`, { memberId: member.id, amountPaise: paid * 100, method: i % 2 ? 'CASH' : 'UPI', paidOn: today }, true);
    if (i % 4 === 1) await call('PUT', `/v1/mess/${pid}/leave`, { memberId: member.id, date: addDays(today, 1), meals: ['LUNCH', 'DINNER'] });
  }
  for (const [meal, text] of Object.entries(m.menu)) await call('PUT', `/v1/mess/${pid}/menu`, { date: today, meal, text });
  console.log(`seeded mess data for ${m.phone}: ${m.plans.length} plans, ${m.members.length} members`);
}

// ── Laundry Manager (LD-1..LD-5): price list, plans, customers and orders for the demo laundries ──
const LAUNDRY = [
  { phone: '9000020005', upiId: 'saafkapde@upi',
    services: [['Wash & fold', 'KG', 60], ['Wash & iron', 'KG', 90], ['Iron only', 'PIECE', 10], ['Dry clean', 'PIECE', 120]],
    plans: [['12 kg a month', 499, 12], ['20 kg a month', 999, 20]],
    customers: [
      ['Aman Verma', 'Sai Shree Residency, room 104', 0], ['Kunal Jain', 'Vidya Vihar Hostel, 203', 1], ['Priya Singh', 'Gayatri Girls PG, room 7', null],
      ['Rohit Meena', 'Coral Park, Sai Shree 201', 0], ['Neha Kumari', 'Shanti Girls Hostel, 9', null], ['Saurabh Yadav', 'Landmark City, Scholars Nest 305', null],
    ],
    // [customer, [[service, qty (kg or pieces)]], pieces, stage]
    orders: [
      [0, [[0, 4.5], [2, 3]], 16, 'DELIVERED'], [1, [[1, 6]], 21, 'READY'], [2, [[0, 3], [3, 1]], 12, 'READY'], [3, [[0, 5.5]], 19, 'RECEIVED'],
      [4, [[0, 2.5], [2, 6]], 11, 'RECEIVED'], [5, [[1, 4]], 14, 'RECEIVED'], [0, [[0, 3.2]], 10, 'RECEIVED'],
    ] },
  { phone: '9000020006', upiId: 'freshfold@upi',
    services: [['Wash & fold', 'KG', 55], ['Iron only', 'PIECE', 8]],
    plans: [['12 kg a month', 499, 12], ['25 kg a month', 899, 25]],
    customers: [['Harsh Agarwal', 'Talwandi, Shiv PG 12', 1], ['Tanvi Bansal', 'Shanti Girls Hostel, 4', null]],
    orders: [[0, [[0, 7]], 24, 'RECEIVED'], [1, [[0, 2], [1, 5]], 9, 'READY']] },
];
for (const l of LAUNDRY) {
  const session = await loginAs(l.phone);
  const pid = session.partners?.[0]?.id;
  if (!pid) continue;
  const base = `/v1/laundry/${pid}`;
  if ((await call('GET', `${base}/services`)).length) {
    console.log(`skip  laundry data for ${l.phone} (price list exists)`);
    continue;
  }
  const services = [];
  for (const [name, unit, price] of l.services) services.push((await call('POST', `${base}/services`, { name, unit, pricePaise: price * 100 })).id);
  const plans = [];
  for (const [name, price, kg] of l.plans) plans.push((await call('POST', `${base}/plans`, { name, pricePaise: price * 100, quotaGrams: kg * 1000 })).id);
  await call('PUT', `${base}/settings`, { upiId: l.upiId });
  const customers = [];
  for (const [i, [name, address, plan]] of l.customers.entries()) {
    const phone = `97${l.phone.slice(-2)}1${String(10000 + i)}`;
    customers.push((await call('POST', `${base}/customers`, { name, phone, address, planId: plan === null ? null : plans[plan] }, true)).id);
  }
  for (const [c, items, pieces, stage] of l.orders) {
    const body = { customerId: customers[c], items: items.map(([s, q]) => ({ serviceId: services[s], qty: l.services[s][1] === 'KG' ? Math.round(q * 10) * 100 : q })), pieces, readyBy: addDays(today, stage === 'RECEIVED' && c === 3 ? 0 : 2) };
    const o = await call('POST', `${base}/orders`, body, true);
    if (stage !== 'RECEIVED') await call('PUT', `${base}/orders/${o.id}/status`, { status: 'READY' });
    if (stage === 'DELIVERED') await call('PUT', `${base}/orders/${o.id}/status`, { status: 'DELIVERED' });
  }
  await call('POST', `${base}/payments`, { customerId: customers[0], amountPaise: 49900, method: 'UPI', paidOn: today }, true);
  console.log(`seeded laundry data for ${l.phone}: ${l.services.length} services, ${l.customers.length} customers, ${l.orders.length} orders`);
}
