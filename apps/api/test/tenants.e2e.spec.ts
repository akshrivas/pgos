import { addDays, daysInclusive, daysInMonth, parseDate, prorateToRupee, rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

describe('FR-3 tenants and stays', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const today = todayIST();

  async function setup() {
    const owner = await signUpOwner(t, '9876543210', {
      rooms: [
        { from: '101', to: '102', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) },
        { from: '201', to: '201', sharing: 2, billingMode: 'ROOM', rentPaise: rupees(12000) },
      ],
    });
    const h = bearer(owner.token);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const [r101, r102, r201] = grid.body.rooms;
    return { owner, h, r101, r102, r201 };
  }

  async function addTenant(h: Record<string, string>, body: Record<string, unknown> = {}) {
    const res = await t.http().post('/v1/tenants').set(h).send({ name: 'Ravi Kumar', phone: '9000000001', ...body }).expect(201);
    return res.body;
  }

  function checkIn(h: Record<string, string>, body: Record<string, unknown>, key = randomUUID()) {
    return t.http().post('/v1/stays').set(h).set('Idempotency-Key', key).send({ checkInDate: today, ...body });
  }

  it('FR-3.2 stores the ID encrypted; screens show the last 4 digits; only the Owner sees the full number', async () => {
    const { owner, h } = await setup();
    const tenant = await addTenant(h, { id: { type: 'AADHAAR', number: '1234 5678 9012', consent: true } });
    expect(tenant).toMatchObject({ idType: 'AADHAAR', idMasked: 'XXXX XXXX 9012', hasIdDetails: true });
    expect(tenant.consentAt).toBeTruthy();

    const row = await t.prisma.withOrg(owner.orgId, (tx) => tx.tenant.findUniqueOrThrow({ where: { id: tenant.id } }));
    expect(row.idNumberEnc).not.toContain('123456789012');
    expect(row.consentText).toMatch(/stay management/);

    const full = await t.http().get(`/v1/tenants/${tenant.id}/id-number`).set(h).expect(200);
    expect(full.body).toEqual({ idType: 'AADHAAR', idNumber: '123456789012' });

    // Manager: masked only.
    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const manager = await login(t, '9123456789');
    const denied = await t.http().get(`/v1/tenants/${tenant.id}/id-number`).set(bearer(manager.accessToken)).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN_ROLE');
    const seen = await t.http().get(`/v1/tenants/${tenant.id}`).set(bearer(manager.accessToken)).expect(200);
    expect(seen.body.tenant.idMasked).toBe('XXXX XXXX 9012');
  });

  it('FR-3.2 refuses an ID without consent', async () => {
    const { h } = await setup();
    const res = await t
      .http()
      .post('/v1/tenants')
      .set(h)
      .send({ name: 'Ravi Kumar', phone: '9000000001', id: { type: 'AADHAAR', number: '123456789012', consent: false } })
      .expect(400);
    expect(JSON.stringify(res.body.details)).toContain('CONSENT_REQUIRED');
  });

  it('FR-3.1 a phone already on file is offered for reuse', async () => {
    const { h } = await setup();
    const first = await addTenant(h);
    const dup = await t.http().post('/v1/tenants').set(h).send({ name: 'Someone Else', phone: '+91 90000 00001' }).expect(409);
    expect(dup.body).toMatchObject({ code: 'TENANT_EXISTS', details: { tenantId: first.id } });
    const lookup = await t.http().get('/v1/tenants/lookup?phone=9000000001').set(h).expect(200);
    expect(lookup.body.tenant.id).toBe(first.id);
  });

  it('acceptance: check-in at ₹7,000 creates a ₹7,000 charge for the first month and shows the bed as Occupied', async () => {
    const { owner, h, r101 } = await setup();
    const tenant = await addTenant(h);
    const res = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);
    expect(res.body.firstCharge).toMatchObject({ periodStart: today, dueDate: today, amountPaise: rupees(7000), backdated: false });
    expect(res.body.firstCharge.periodEnd > today).toBe(true);
    expect(res.body.stay).toMatchObject({ status: 'ACTIVE', rentPaise: rupees(7000), depositAgreedPaise: rupees(7000), room: { number: '101' }, bed: { label: 'A' } });

    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    expect(grid.body.rooms[0].beds[0]).toMatchObject({ occupancy: 'OCCUPIED', stay: { tenantName: 'Ravi Kumar' } });

    const profile = await t.http().get(`/v1/tenants/${tenant.id}`).set(h).expect(200);
    expect(profile.body).toMatchObject({ status: 'ACTIVE', currentStay: { balancePaise: rupees(7000), duesPaise: rupees(7000), depositHeldPaise: 0 } });
    expect(profile.body.currentStay.ledger).toHaveLength(1);
  });

  it('FR-4.2 fixed day-1 cycle prorates the first charge by days', async () => {
    const { owner, h, r101 } = await setup();
    await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ billingCycle: { type: 'FIXED_DAY', day: 1 } }).expect(200);
    const tenant = await addTenant(h);
    const res = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);
    const d = parseDate(today);
    const end = `${today.slice(0, 8)}${String(daysInMonth(d.year, d.month)).padStart(2, '0')}`;
    const expected = d.day === 1 ? rupees(7000) : prorateToRupee(rupees(7000), daysInclusive(today, end), daysInMonth(d.year, d.month));
    expect(res.body.firstCharge).toMatchObject({ periodStart: today, periodEnd: end, amountPaise: expected });
  });

  it('acceptance: the same check-in sent twice with one Idempotency-Key is recorded once', async () => {
    const { owner, h, r101 } = await setup();
    const tenant = await addTenant(h);
    const key = randomUUID();
    const body = { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) };
    const [a, b] = await Promise.all([checkIn(h, body, key), checkIn(h, body, key)]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.body.stay.id).toBe(a.body.stay.id);
    const again = await checkIn(h, body, key).expect(201);
    expect(again.body.stay.id).toBe(a.body.stay.id);
    expect(await t.prisma.withOrg(owner.orgId, (tx) => tx.stay.count())).toBe(1);
    expect(await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.count())).toBe(1);

    const reused = await checkIn(h, { ...body, rentPaise: rupees(1) }, key).expect(409);
    expect(reused.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    const missing = await t.http().post('/v1/stays').set(h).send({ ...body, checkInDate: today }).expect(400);
    expect(missing.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('only vacant beds can be taken; a tenant has one stay at a time; billing mode must match', async () => {
    const { h, r101, r201 } = await setup();
    const a = await addTenant(h);
    const b = await addTenant(h, { name: 'Sunil Rao', phone: '9000000002' });
    await checkIn(h, { tenantId: a.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);

    const taken = await checkIn(h, { tenantId: b.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(409);
    expect(taken.body.code).toBe('BED_NOT_VACANT');
    const twice = await checkIn(h, { tenantId: a.id, roomId: r101.id, bedId: r101.beds[1].id, rentPaise: rupees(7000) }).expect(409);
    expect(twice.body.code).toBe('TENANT_HAS_ACTIVE_STAY');
    const bedInRoomMode = await checkIn(h, { tenantId: b.id, roomId: r201.id, bedId: r201.beds[0].id, rentPaise: rupees(12000) }).expect(409);
    expect(bedInRoomMode.body.code).toBe('ROOM_BILLING_MISMATCH');

    // FR-2.4 whole-room stay: every bed in the room shows as occupied.
    await checkIn(h, { tenantId: b.id, roomId: r201.id, bedId: null, rentPaise: rupees(12000), otherOccupants: ['Amit'] }).expect(201);
  });

  it('activation: an existing tenant entered with an old check-in date is billed from the current period only', async () => {
    const { h, r101 } = await setup();
    const tenant = await addTenant(h);
    const res = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(6500), checkInDate: addDays(today, -200) }).expect(201);
    expect(res.body.firstCharge.backdated).toBe(true);
    expect(res.body.firstCharge.periodStart <= today && res.body.firstCharge.periodEnd >= today).toBe(true);
    expect(res.body.firstCharge.amountPaise).toBe(rupees(6500));
  });

  it('FR-3.5 bed transfer ends the old allocation, starts the new one and charges the rent difference for the remaining days', async () => {
    const { owner, h, r101, r102 } = await setup();
    await t.http().patch(`/v1/beds/${r102.beds[0].id}`).set(h).send({ bedRentPaise: rupees(8500) }).expect(200);
    const tenant = await addTenant(h);
    const ci = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000), checkInDate: addDays(today, -10) }).expect(201);
    const stayId = ci.body.stay.id;
    const { periodStart, periodEnd } = ci.body.firstCharge;

    const res = await t.http().post(`/v1/stays/${stayId}/transfer`).set(h).send({ roomId: r102.id, bedId: r102.beds[0].id, date: today }).expect(200);
    expect(res.body.stay).toMatchObject({ rentPaise: rupees(8500), room: { number: '102' }, bed: { label: 'A' } });
    expect(res.body.stay.allocations).toHaveLength(2);
    expect(res.body.stay.allocations[0].endDate).toBe(addDays(today, -1));
    const expected = prorateToRupee(rupees(1500), daysInclusive(today, periodEnd), daysInclusive(periodStart, periodEnd));
    expect(res.body.adjustment).toMatchObject({ type: 'EXTRA', amountPaise: expected });

    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    expect(grid.body.rooms[0].beds[0].occupancy).toBe('VACANT');
    expect(grid.body.rooms[1].beds[0].occupancy).toBe('OCCUPIED');

    // Moving to a cheaper bed gives the difference back as a partial reversal of the RENT charge.
    const back = await t.http().post(`/v1/stays/${stayId}/transfer`).set(h).send({ roomId: r101.id, bedId: r101.beds[1].id, date: today }).expect(200);
    expect(back.body.adjustment.type).toBe('REVERSAL');
    expect(back.body.adjustment.amountPaise).toBe(-expected);
  });

  it('FR-3.6 rent change applies from the effective date; existing charges are unchanged', async () => {
    const { owner, h, r101 } = await setup();
    const tenant = await addTenant(h);
    const ci = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);
    const effective = addDays(ci.body.firstCharge.periodEnd, 1);
    const res = await t.http().post(`/v1/stays/${ci.body.stay.id}/rent-change`).set(h).send({ rentPaise: rupees(7500), effectiveDate: effective }).expect(200);
    expect(res.body.rentPaise).toBe(rupees(7500));
    expect(res.body.allocations.map((a: { rentPaise: number }) => a.rentPaise)).toEqual([rupees(7000), rupees(7500)]);
    const charges = await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.findMany());
    expect(charges).toHaveLength(1);
    expect(Number(charges[0]!.amountPaise)).toBe(rupees(7000));
  });

  it('FR-3.7 notice: the bed shows Notice; expected checkout defaults to the notice period', async () => {
    const { owner, h, r101 } = await setup();
    const tenant = await addTenant(h);
    const ci = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);
    const res = await t.http().post(`/v1/stays/${ci.body.stay.id}/notice`).set(h).send({ noticeDate: today }).expect(200);
    expect(res.body).toMatchObject({ status: 'NOTICE', noticeDate: today, expectedCheckoutDate: addDays(today, 30) });
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    expect(grid.body.rooms[0].beds[0].occupancy).toBe('NOTICE');
    const withdrawn = await t.http().post(`/v1/stays/${ci.body.stay.id}/notice/withdraw`).set(h).expect(200);
    expect(withdrawn.body.status).toBe('ACTIVE');
  });

  it('FR-3.9 search by name, phone or room and filter by status', async () => {
    const { h, r101 } = await setup();
    const ravi = await addTenant(h);
    await addTenant(h, { name: 'Sunil Rao', phone: '9000000002' });
    await checkIn(h, { tenantId: ravi.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);

    const all = await t.http().get('/v1/tenants').set(h).expect(200);
    expect(all.body.map((x: { name: string; status: string }) => [x.name, x.status])).toEqual([
      ['Ravi Kumar', 'ACTIVE'],
      ['Sunil Rao', 'NEW'],
    ]);
    expect(all.body[0]).toMatchObject({ roomNumber: '101', bedLabel: 'A', rentPaise: rupees(7000), balancePaise: rupees(7000) });
    expect((await t.http().get('/v1/tenants?q=sunil').set(h)).body).toHaveLength(1);
    expect((await t.http().get('/v1/tenants?q=00002').set(h)).body[0].name).toBe('Sunil Rao');
    expect((await t.http().get('/v1/tenants?q=101').set(h)).body[0].name).toBe('Ravi Kumar');
    expect((await t.http().get('/v1/tenants?status=ACTIVE').set(h)).body).toHaveLength(1);
    expect((await t.http().get('/v1/tenants?status=PAST').set(h)).body).toHaveLength(0);
  });

  it('managers see tenants of their properties only, and can check in there', async () => {
    const { owner, h, r101 } = await setup();
    const other = await t.http().post('/v1/properties').set(h).send({ name: 'Other PG', genderType: 'GIRLS' }).expect(201);
    await t.http().post(`/v1/properties/${other.body.id}/rooms/bulk`).set(h).send({ from: '1', to: '1', sharing: 1, billingMode: 'BED', rentPaise: rupees(5000) }).expect(201);
    const otherGrid = await t.http().get(`/v1/properties/${other.body.id}/rooms`).set(h).expect(200);
    const hidden = await addTenant(h, { name: 'Hidden Person', phone: '9000000009' });
    await checkIn(h, { tenantId: hidden.id, roomId: otherGrid.body.rooms[0].id, bedId: otherGrid.body.rooms[0].beds[0].id, rentPaise: rupees(5000) }).expect(201);

    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const m = bearer((await login(t, '9123456789')).accessToken);
    const mine = await addTenant(m, { name: 'Manager Added', phone: '9000000003' });
    await checkIn(m, { tenantId: mine.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000) }).expect(201);
    const list = await t.http().get('/v1/tenants').set(m).expect(200);
    expect(list.body.map((x: { name: string }) => x.name)).toEqual(['Manager Added']);
    await t.http().get(`/v1/tenants/${hidden.id}`).set(m).expect(403);
    const fresh = await addTenant(m, { name: 'Fresh Person', phone: '9000000004' });
    const denied = await checkIn(m, { tenantId: fresh.id, roomId: otherGrid.body.rooms[0].id, bedId: otherGrid.body.rooms[0].beds[0].id, rentPaise: rupees(5000) });
    expect(denied.status).toBe(403);
  });

  it('FR-11.1 check-in, transfer and notice are audited', async () => {
    const { owner, h, r101, r102 } = await setup();
    const tenant = await addTenant(h);
    const ci = await checkIn(h, { tenantId: tenant.id, roomId: r101.id, bedId: r101.beds[0].id, rentPaise: rupees(7000), checkInDate: addDays(today, -3) }).expect(201);
    await t.http().post(`/v1/stays/${ci.body.stay.id}/transfer`).set(h).send({ roomId: r102.id, bedId: r102.beds[0].id, date: today }).expect(200);
    await t.http().post(`/v1/stays/${ci.body.stay.id}/notice`).set(h).send({ noticeDate: today }).expect(200);
    const actions = await t.prisma.withOrg(owner.orgId, (tx) => tx.auditLog.findMany({ where: { entity: 'stays' }, orderBy: { createdAt: 'asc' } }));
    expect(actions.map((a) => a.action)).toEqual(['stay.checkIn', 'stay.transfer', 'stay.notice']);
  });
});
