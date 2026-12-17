import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

describe('FR-1.2 / FR-1.3 onboarding and FR-2 inventory', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  it('acceptance: a new owner adds a PG with 7 rooms and 20 beds and reaches Today', async () => {
    const owner = await signUpOwner(t, '9876543210', {
      rooms: [
        { from: '101', to: '104', sharing: 3, billingMode: 'BED', rentPaise: 600000, floorLabel: '1st' },
        { from: '201', to: '202', sharing: 3, billingMode: 'BED', rentPaise: 650000, floorLabel: '2nd' },
        { from: '203', to: '203', sharing: 2, billingMode: 'ROOM', rentPaise: 1400000, floorLabel: '2nd', amenities: ['AC'] },
      ],
    });
    expect(owner.body).toMatchObject({
      org: { name: 'Asha PGs', language: 'hi' },
      property: { name: 'Sai Shree PG', receiptPrefix: 'SSP', upiId: 'asha@okaxis', settings: { billingCycle: { type: 'ANNIVERSARY' }, graceDays: 5 } },
      roomsCreated: 7,
    });

    const me = await t.http().get('/v1/me').set(bearer(owner.token)).expect(200);
    expect(me.body).toMatchObject({ needsOnboarding: false, user: { name: 'Asha', language: 'hi' }, memberships: [{ role: 'OWNER' }] });

    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(bearer(owner.token)).expect(200);
    expect(grid.body.rooms.map((r: { number: string }) => r.number)).toEqual(['101', '102', '103', '104', '201', '202', '203']);
    expect(grid.body.occupancy).toMatchObject({ totalBeds: 20, activeBeds: 20, vacantBeds: 20, occupancyPct: 0 });
    expect(grid.body.rooms[0].beds.map((b: { label: string; occupancy: string; bedRentPaise: number }) => [b.label, b.occupancy, b.bedRentPaise])).toEqual([
      ['A', 'VACANT', 600000],
      ['B', 'VACANT', 600000],
      ['C', 'VACANT', 600000],
    ]);
    expect(grid.body.rooms[6]).toMatchObject({ billingMode: 'ROOM', roomRentPaise: 1400000, amenities: ['AC'] });

    // Today needs nothing else to load; the audit trail recorded the setup.
    const audits = await t.prisma.asSystem((tx) => tx.auditLog.findMany({ where: { orgId: owner.orgId } }));
    expect(audits.map((a) => a.action).sort()).toEqual(['org.create', 'property.create', 'room.bulkCreate', 'room.bulkCreate', 'room.bulkCreate']);
  });

  it('onboarding happens once', async () => {
    const owner = await signUpOwner(t, '9876543210');
    const res = await t
      .http()
      .post('/v1/onboarding')
      .set(bearer(owner.token))
      .send({ name: 'A', language: 'en', orgName: 'Again', property: { name: 'X PG', genderType: 'COED' } })
      .expect(409);
    expect(res.body.code).toBe('ALREADY_ONBOARDED');
  });

  it('FR-2.2 refuses rooms that already exist', async () => {
    const owner = await signUpOwner(t, '9876543210');
    const url = `/v1/properties/${owner.propertyId}/rooms/bulk`;
    await t.http().post(url).set(bearer(owner.token)).send({ from: '101', to: '103', sharing: 2, billingMode: 'BED', rentPaise: 500000 }).expect(201);
    const res = await t.http().post(url).set(bearer(owner.token)).send({ from: '103', to: '105', sharing: 2, billingMode: 'BED', rentPaise: 500000 }).expect(409);
    expect(res.body).toMatchObject({ code: 'ROOM_EXISTS', details: { numbers: ['103'] } });
  });

  it('FR-2.2 simple setup saves several room groups together, or none on a clash', async () => {
    const owner = await signUpOwner(t, '9876543210');
    const url = `/v1/properties/${owner.propertyId}/rooms/groups`;
    const ok = await t
      .http()
      .post(url)
      .set(bearer(owner.token))
      .send({
        groups: [
          { from: '101', to: '110', sharing: 2, billingMode: 'BED', rentPaise: 700000 },
          { from: '111', to: '112', sharing: 3, billingMode: 'BED', rentPaise: 600000, amenities: ['AC'] },
        ],
      })
      .expect(201);
    expect(ok.body).toEqual({ created: 12 });
    const clash = await t
      .http()
      .post(url)
      .set(bearer(owner.token))
      .send({
        groups: [
          { from: '201', to: '202', sharing: 1, billingMode: 'BED', rentPaise: 900000 },
          { from: '112', to: '113', sharing: 1, billingMode: 'BED', rentPaise: 900000 },
        ],
      })
      .expect(409);
    expect(clash.body).toMatchObject({ code: 'ROOM_EXISTS', details: { numbers: ['112'] } });
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(bearer(owner.token)).expect(200);
    expect(grid.body.rooms).toHaveLength(12);
    expect(grid.body.occupancy.totalBeds).toBe(26);
  });

  it('FR-2.3 a room edit can set the rent of every bed (new stays only)', async () => {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '101', sharing: 2, billingMode: 'BED', rentPaise: 500000 }] });
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(bearer(owner.token)).expect(200);
    const room = grid.body.rooms[0];
    const updated = await t
      .http()
      .patch(`/v1/rooms/${room.id}`)
      .set(bearer(owner.token))
      .send({ sharing: 3, bedRentPaise: 650000, floorLabel: '1st', amenities: ['AC'] })
      .expect(200);
    expect(updated.body.beds.map((b: { label: string; bedRentPaise: number }) => [b.label, b.bedRentPaise])).toEqual([
      ['A', 650000],
      ['B', 650000],
      ['C', 650000],
    ]);
    expect(updated.body).toMatchObject({ floorLabel: '1st', amenities: ['AC'], sharing: 3 });
  });

  it('FR-2.3 edits sharing and blocks a bed for repair', async () => {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '101', sharing: 2, billingMode: 'BED', rentPaise: 500000 }] });
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(bearer(owner.token)).expect(200);
    const room = grid.body.rooms[0];

    const updated = await t.http().patch(`/v1/rooms/${room.id}`).set(bearer(owner.token)).send({ sharing: 3 }).expect(200);
    expect(updated.body.beds.map((b: { label: string }) => b.label)).toEqual(['A', 'B', 'C']);

    const bedC = updated.body.beds[2];
    await t.http().patch(`/v1/beds/${bedC.id}`).set(bearer(owner.token)).send({ status: 'BLOCKED' }).expect(200);
    const after = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(bearer(owner.token)).expect(200);
    expect(after.body.occupancy).toMatchObject({ totalBeds: 3, activeBeds: 2, blockedBeds: 1 });
    expect(after.body.rooms[0].beds[2].occupancy).toBe('BLOCKED');
  });

  it('FSD §6 settings: owner changes grace days and late fee; invalid values are refused', async () => {
    const owner = await signUpOwner(t, '9876543210');
    const url = `/v1/properties/${owner.propertyId}/settings`;
    const res = await t
      .http()
      .patch(url)
      .set(bearer(owner.token))
      .send({ graceDays: 3, lateFee: { type: 'PER_DAY', perDayPaise: 5000, capPaise: 50000 } })
      .expect(200);
    expect(res.body).toMatchObject({ graceDays: 3, lateFee: { type: 'PER_DAY' }, noticeDays: 30 });
    await t.http().patch(url).set(bearer(owner.token)).send({ graceDays: 30 }).expect(400);
  });

  it('FR-2.1 owner adds and deactivates a second property', async () => {
    const owner = await signUpOwner(t, '9876543210');
    const created = await t.http().post('/v1/properties').set(bearer(owner.token)).send({ name: 'Green Girls PG', genderType: 'GIRLS' }).expect(201);
    expect(created.body.receiptPrefix).toBe('GGP');
    const list = await t.http().get('/v1/properties').set(bearer(owner.token)).expect(200);
    expect(list.body).toHaveLength(2);
    const res = await t.http().patch(`/v1/properties/${created.body.id}`).set(bearer(owner.token)).send({ status: 'INACTIVE' }).expect(200);
    expect(res.body.status).toBe('INACTIVE');
  });

  it('organisations are isolated from each other', async () => {
    const a = await signUpOwner(t, '9876543210');
    const b = await signUpOwner(t, '9123456789');
    await t.http().get(`/v1/properties/${a.propertyId}`).set(bearer(b.token)).expect(404);
    const list = await t.http().get('/v1/properties').set(bearer(b.token)).expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toEqual([b.propertyId]);
    await t.http().patch(`/v1/properties/${a.propertyId}/settings`).set(bearer(b.token)).send({ graceDays: 1 }).expect(404);
  });

  it('a session login after onboarding lands in the organisation', async () => {
    await signUpOwner(t, '9876543210');
    t.sms.codes.clear();
    await t.prisma.otpChallenge.deleteMany();
    const again = await login(t, '9876543210');
    expect(again.currentOrgId).toBeTruthy();
    expect(again.needsOnboarding).toBe(false);
  });
});
