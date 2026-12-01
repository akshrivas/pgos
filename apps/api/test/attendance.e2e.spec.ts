import { addDays, rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** Roll call (attendance) and the one-time fee at check-in. */
describe('Attendance and check-in fee', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function setup() {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '103', sharing: 1, billingMode: 'BED', rentPaise: rupees(9000) }] });
    const h = bearer(owner.token);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const rooms = grid.body.rooms;
    const checkIn = async (i: number, name: string, extra: Record<string, unknown> = {}, body: Record<string, unknown> = {}) => {
      const tenant = await t.http().post('/v1/tenants').set(h).send({ name, phone: `90000000${10 + i}`, language: 'en', ...extra }).expect(201);
      const ci = await t
        .http()
        .post('/v1/stays')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .send({ tenantId: tenant.body.id, roomId: rooms[i].id, bedId: rooms[i].beds[0].id, checkInDate: todayIST(), rentPaise: rupees(9000), ...body })
        .expect(201);
      return ci.body;
    };
    return { owner, h, checkIn };
  }

  it('marks a day, replaces marks on a second save, and lets the parent of an absent tenant be told', async () => {
    const { owner, h, checkIn } = await setup();
    const ravi = (await checkIn(0, 'Ravi Kumar', { emergencyName: 'Suresh Kumar', emergencyPhone: '9000000099' })).stay;
    const sunil = (await checkIn(1, 'Sunil Rao')).stay;
    const q = `/v1/attendance?propertyId=${owner.propertyId}&date=${todayIST()}`;

    const empty = await t.http().get(q).set(h).expect(200);
    expect(empty.body).toMatchObject({ marked: false, counts: { total: 2, unmarked: 2 } });
    expect(empty.body.rows.map((r: { roomNumber: string }) => r.roomNumber)).toEqual(['101', '102']);

    const first = await t
      .http()
      .put('/v1/attendance')
      .set(h)
      .send({ propertyId: owner.propertyId, date: todayIST(), marks: [{ stayId: ravi.id, status: 'ABSENT' }, { stayId: sunil.id, status: 'PRESENT' }] })
      .expect(200);
    expect(first.body).toMatchObject({ marked: true, counts: { total: 2, present: 1, absent: 1, leave: 0, unmarked: 0 } });

    const msg = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'ABSENCE', stayId: ravi.id, to: 'GUARDIAN', date: todayIST() }).expect(200);
    expect(msg.body.url).toMatch(/^https:\/\/wa\.me\/919000000099\?text=/);
    expect(msg.body.text).toMatch(/^Hello Suresh Kumar, Ravi Kumar was not present at .* at roll call on .* Please let us know on \+91 98765 43210\.$/);
    await t.http().post('/v1/messages/log').set(h).send({ kind: 'ABSENCE', stayId: ravi.id }).expect(201);

    // Not absent, or to the tenant: refused.
    await t.http().post('/v1/messages/compose').set(h).send({ kind: 'ABSENCE', stayId: sunil.id, to: 'GUARDIAN', date: todayIST() }).expect(409);
    await t.http().post('/v1/messages/compose').set(h).send({ kind: 'ABSENCE', stayId: ravi.id, date: todayIST() }).expect(400);

    // Ravi came back: the second save replaces his mark.
    const second = await t.http().put('/v1/attendance').set(h).send({ propertyId: owner.propertyId, date: todayIST(), marks: [{ stayId: ravi.id, status: 'LEAVE' }] }).expect(200);
    expect(second.body.counts).toMatchObject({ present: 1, absent: 0, leave: 1 });
    expect(await t.prisma.asSystem((tx) => tx.attendanceMark.count())).toBe(2);
    // RLS: without an org, nothing is visible.
    expect(await t.prisma.attendanceMark.count()).toBe(0);

    const audit = await t.prisma.asSystem((tx) => tx.auditLog.findMany({ where: { action: 'attendance.mark' } }));
    expect(audit).toHaveLength(2);
  });

  it('refuses future dates, tenants not staying there, and duplicates; a Manager can mark', async () => {
    const { owner, h, checkIn } = await setup();
    const ravi = (await checkIn(0, 'Ravi Kumar')).stay;
    await t
      .http()
      .put('/v1/attendance')
      .set(h)
      .send({ propertyId: owner.propertyId, date: addDays(todayIST(), 1), marks: [{ stayId: ravi.id, status: 'PRESENT' }] })
      .expect(409)
      .expect((r) => expect(r.body.code).toBe('DATE_INVALID'));
    // Before the check-in date the tenant was not staying there.
    await t
      .http()
      .put('/v1/attendance')
      .set(h)
      .send({ propertyId: owner.propertyId, date: addDays(todayIST(), -1), marks: [{ stayId: ravi.id, status: 'PRESENT' }] })
      .expect(400)
      .expect((r) => expect(r.body.code).toBe('VALIDATION_FAILED'));
    await t
      .http()
      .put('/v1/attendance')
      .set(h)
      .send({ propertyId: owner.propertyId, date: todayIST(), marks: [{ stayId: ravi.id, status: 'PRESENT' }, { stayId: ravi.id, status: 'ABSENT' }] })
      .expect(400);

    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const m = bearer((await login(t, '9123456789')).accessToken);
    await t.http().put('/v1/attendance').set(m).send({ propertyId: owner.propertyId, date: todayIST(), marks: [{ stayId: ravi.id, status: 'PRESENT' }] }).expect(200);
  });

  it('adds the one-time check-in fee from the property setting; it can be changed per check-in', async () => {
    const { owner, h, checkIn } = await setup();
    await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ checkInFeePaise: rupees(2000) }).expect(200);

    const a = await checkIn(0, 'Ravi Kumar');
    expect(a.checkInFee).toMatchObject({ amountPaise: rupees(2000), dueDate: todayIST() });
    const ledger = await t.http().get(`/v1/stays/${a.stay.id}/ledger`).set(h).expect(200);
    expect(ledger.body.duesPaise).toBe(rupees(9000) + rupees(2000));

    const b = await checkIn(1, 'Sunil Rao', {}, { checkInFeePaise: 0 });
    expect(b.checkInFee).toBeNull();

    // An existing tenant entered back-dated (activation) gets no fee by default.
    const c = await checkIn(2, 'Amit Shah', {}, { checkInDate: addDays(todayIST(), -45) });
    expect(c.firstCharge.backdated).toBe(true);
    expect(c.checkInFee).toBeNull();
  });
});
