import { addDays, rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { JobsService } from '../src/money/jobs.service';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

describe('FR-4 / FR-5 / FR-6 money core', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const today = todayIST();

  async function setup(settings?: Record<string, unknown>) {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '102', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }] });
    const h = bearer(owner.token);
    if (settings) await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send(settings).expect(200);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const room = grid.body.rooms[0];
    const tenant = await t.http().post('/v1/tenants').set(h).send({ name: 'Ravi Kumar', phone: '9000000001' }).expect(201);
    return { owner, h, room, tenantId: tenant.body.id as string };
  }

  async function checkIn(h: Record<string, string>, tenantId: string, roomId: string, bedId: string, extra: Record<string, unknown> = {}) {
    const res = await t
      .http()
      .post('/v1/stays')
      .set(h)
      .set('Idempotency-Key', randomUUID())
      .send({ tenantId, roomId, bedId, checkInDate: today, rentPaise: rupees(7000), ...extra })
      .expect(201);
    return res.body as { stay: { id: string }; firstCharge: { periodStart: string; periodEnd: string; amountPaise: number } };
  }

  function pay(h: Record<string, string>, body: Record<string, unknown>, key = randomUUID()) {
    return t.http().post('/v1/payments').set(h).set('Idempotency-Key', key).send({ method: 'CASH', ...body });
  }

  it('acceptance: ₹4,000 against ₹7,000 shows ₹3,000 due; the next ₹5,000 clears it and leaves ₹2,000 credit', async () => {
    const { h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    const p1 = await pay(h, { stayId: stay.id, amountPaise: rupees(4000) }).expect(201);
    expect(p1.body.balancePaise).toBe(rupees(3000));
    expect(p1.body.payment.receiptNo).toBe('SSP-000001');
    const p2 = await pay(h, { stayId: stay.id, amountPaise: rupees(5000), method: 'UPI', reference: 'UTR123' }).expect(201);
    expect(p2.body.balancePaise).toBe(-rupees(2000));
    expect(p2.body.payment.receiptNo).toBe('SSP-000002');

    const ledger = await t.http().get(`/v1/stays/${stay.id}/ledger`).set(h).expect(200);
    expect(ledger.body).toMatchObject({ duesPaise: 0, creditPaise: rupees(2000), balancePaise: -rupees(2000) });
    expect(ledger.body.charges[0].status).toBe('PAID');
  });

  it('acceptance: saving the same payment twice with one Idempotency-Key records it once', async () => {
    const { owner, h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    const key = randomUUID();
    const [a, b] = await Promise.all([pay(h, { stayId: stay.id, amountPaise: rupees(1000) }, key), pay(h, { stayId: stay.id, amountPaise: rupees(1000) }, key)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.payment.id).toBe(b.body.payment.id);
    expect(await t.prisma.withOrg(owner.orgId, (tx) => tx.payment.count())).toBe(1);
    // The receipt number was not consumed by the duplicate.
    const next = await pay(h, { stayId: stay.id, amountPaise: rupees(1000) }).expect(201);
    expect(next.body.payment.receiptNo).toBe('SSP-000002');
  });

  it('acceptance: a receipt link opens without login and shows "Cancelled" after the Owner reverses the payment', async () => {
    const { h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    const p = await pay(h, { stayId: stay.id, amountPaise: rupees(7000), method: 'UPI' }).expect(201);
    const path = new URL(p.body.receiptUrl).pathname;
    expect(path).toMatch(/^\/r\/[\w-]{20,}$/);
    expect(p.body.whatsapp.url).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);

    const page = await t.http().get(path).expect(200);
    expect(page.text).toContain('Sai Shree PG');
    expect(page.text).toContain('Ravi Kumar');
    expect(page.text).toContain('₹7,000');
    expect(page.text).toContain('SSP-000001');
    expect(page.text).not.toContain('CANCELLED');

    const noReason = await t.http().post(`/v1/payments/${p.body.payment.id}/reverse`).set(h).send({ reason: '' }).expect(400);
    expect(JSON.stringify(noReason.body.details)).toContain('REASON_REQUIRED');
    await t.http().post(`/v1/payments/${p.body.payment.id}/reverse`).set(h).send({ reason: 'Entered twice' }).expect(200);
    const again = await t.http().post(`/v1/payments/${p.body.payment.id}/reverse`).set(h).send({ reason: 'Entered twice' }).expect(409);
    expect(again.body.code).toBe('ALREADY_REVERSED');
    expect((await t.http().get(path).expect(200)).text).toContain('CANCELLED');
    await t.http().get('/r/not-a-real-token-xxxxxxxxxxxx').expect(404);

    const ledger = await t.http().get(`/v1/stays/${stay.id}/ledger`).set(h).expect(200);
    expect(ledger.body.duesPaise).toBe(rupees(7000));
  });

  it('acceptance: a Manager cannot reverse a payment; every Manager payment is in the Owner\'s activity log', async () => {
    const { owner, h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const manager = await login(t, '9123456789');
    const m = bearer(manager.accessToken);
    const p = await pay(m, { stayId: stay.id, amountPaise: rupees(2000) }).expect(201);
    const denied = await t.http().post(`/v1/payments/${p.body.payment.id}/reverse`).set(m).send({ reason: 'oops' }).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN_ROLE');
    const discount = await t.http().post(`/v1/stays/${stay.id}/charges`).set(m).send({ kind: 'DISCOUNT', amountPaise: rupees(100), dueDate: today, note: 'Festival' }).expect(403);
    expect(discount.body.code).toBe('FORBIDDEN_ROLE');

    const audit = await t.prisma.withOrg(owner.orgId, (tx) => tx.auditLog.findMany({ where: { action: 'payment.create' } }));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorUserId).toBe(manager.user.id);
    const byManager = await t.http().get(`/v1/payments?by=${manager.user.id}`).set(h).expect(200);
    expect(byManager.body).toHaveLength(1);
    expect(byManager.body[0]).toMatchObject({ tenantName: 'Ravi Kumar', amountPaise: rupees(2000) });
  });

  it('acceptance: deposits never appear in collected income or profit', async () => {
    const { owner, h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    await pay(h, { stayId: stay.id, amountPaise: rupees(7000), purpose: 'DEPOSIT' }).expect(201);
    await pay(h, { stayId: stay.id, amountPaise: rupees(3000) }).expect(201);

    const dash = await t.http().get('/v1/dashboard/today').set(h).expect(200);
    expect(dash.body.money).toMatchObject({ billedPaise: rupees(7000), collectedPaise: rupees(3000), pendingPaise: rupees(4000), profitPaise: rupees(3000), depositsHeldPaise: rupees(7000) });
    const deposit = await t.http().get(`/v1/stays/${stay.id}/deposit`).set(h).expect(200);
    expect(deposit.body).toMatchObject({ agreedPaise: rupees(7000), heldPaise: rupees(7000), pendingPaise: 0 });
    const ledger = await t.http().get(`/v1/stays/${stay.id}/ledger`).set(h).expect(200);
    expect(ledger.body.duesPaise).toBe(rupees(4000));
    void owner;
  });

  it('acceptance: Today, the dues list and the tenant ledger show the same pending amount', async () => {
    const { h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    await pay(h, { stayId: stay.id, amountPaise: rupees(2500) }).expect(201);
    await t.http().post(`/v1/stays/${stay.id}/charges`).set(h).send({ kind: 'ELECTRICITY', amountPaise: rupees(450), dueDate: today, note: 'Meter: 45 units' }).expect(201);

    const dash = await t.http().get('/v1/dashboard/today').set(h).expect(200);
    const dues = await t.http().get('/v1/dues').set(h).expect(200);
    const profile = await t.http().get(`/v1/tenants/${tenantId}`).set(h).expect(200);
    const expected = rupees(7000 + 450 - 2500);
    expect(dash.body.money.pendingPaise).toBe(expected);
    expect(dues.body[0]).toMatchObject({ tenantName: 'Ravi Kumar', duesPaise: expected, oldestDueDate: today });
    expect(profile.body.currentStay.duesPaise).toBe(expected);
  });

  it('FR-4.1 / FR-5.3 the daily job creates the next rent charge 3 days ahead, once; advance credit settles it', async () => {
    const { owner, h, room, tenantId } = await setup();
    const { stay, firstCharge } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    await pay(h, { stayId: stay.id, amountPaise: rupees(9000) }).expect(201); // ₹2,000 advance
    const jobs = t.app.get(JobsService);

    const early = await jobs.runDaily(addDays(firstCharge.periodEnd, -3));
    expect(early.rentCharges).toBe(0);
    const run = await jobs.runDaily(addDays(firstCharge.periodEnd, -2));
    expect(run).toMatchObject({ rentCharges: 1, errors: [] });
    const rerun = await jobs.runDaily(addDays(firstCharge.periodEnd, -2));
    expect(rerun.rentCharges).toBe(0);

    const charges = await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.findMany({ orderBy: { periodStart: 'asc' } }));
    expect(charges).toHaveLength(2);
    expect(charges[1]!.periodStart!.toISOString().slice(0, 10)).toBe(addDays(firstCharge.periodEnd, 1));
    const ledger = await t.http().get(`/v1/stays/${stay.id}/ledger`).set(h).expect(200);
    expect(ledger.body.duesPaise).toBe(rupees(5000));
    const allocations = await t.prisma.withOrg(owner.orgId, (tx) => tx.paymentAllocation.findMany());
    expect(allocations.map((a) => Number(a.amountPaise)).sort((x, y) => x - y)).toEqual([rupees(2000), rupees(7000)]);
  });

  it('FR-4.3 / §6.3 late fee after the grace period; a waived fee is never re-created', async () => {
    const { owner, h, room, tenantId } = await setup({ graceDays: 2, lateFee: { type: 'FLAT', amountPaise: rupees(200) } });
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    const jobs = t.app.get(JobsService);
    expect((await jobs.runDaily(addDays(today, 2))).lateFees).toBe(0);
    expect((await jobs.runDaily(addDays(today, 3))).lateFees).toBe(1);
    expect((await jobs.runDaily(addDays(today, 4))).lateFees).toBe(0);

    const fee = await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.findFirstOrThrow({ where: { kind: 'LATE_FEE' } }));
    expect(Number(fee.amountPaise)).toBe(rupees(200));
    await t.http().post(`/v1/charges/${fee.id}/reverse`).set(h).send({ reason: 'First month, waived' }).expect(200);
    expect((await jobs.runDaily(addDays(today, 5))).lateFees).toBe(0);
    const ledger = await t.http().get(`/v1/stays/${stay.id}/ledger`).set(h).expect(200);
    expect(ledger.body.duesPaise).toBe(rupees(7000));
  });

  it('§6.3 an existing tenant entered with rent already overdue gets the full grace period from the day of entry', async () => {
    const { owner, h, room, tenantId } = await setup({ graceDays: 3, lateFee: { type: 'FLAT', amountPaise: rupees(200) } });
    // Checked in 40 days ago: the current period's due date is already past when the owner enters it.
    const res = await t
      .http()
      .post('/v1/stays')
      .set(h)
      .set('Idempotency-Key', randomUUID())
      .send({ tenantId, roomId: room.id, bedId: room.beds[0].id, checkInDate: addDays(today, -40), rentPaise: rupees(7000) })
      .expect(201);
    expect(res.body.firstCharge.dueDate < today).toBe(true);
    const jobs = t.app.get(JobsService);
    expect((await jobs.runDaily(today)).lateFees).toBe(0);
    expect((await jobs.runDaily(addDays(today, 3))).lateFees).toBe(0);
    expect((await jobs.runDaily(addDays(today, 4))).lateFees).toBe(1);
    void owner;
  });

  it('per-day late fee grows by reversal and re-creation until the cap', async () => {
    const { owner, h, room, tenantId } = await setup({ graceDays: 0, lateFee: { type: 'PER_DAY', perDayPaise: rupees(50), capPaise: rupees(120) } });
    await checkIn(h, tenantId, room.id, room.beds[0].id);
    const jobs = t.app.get(JobsService);
    await jobs.runDaily(addDays(today, 1));
    await jobs.runDaily(addDays(today, 2));
    await jobs.runDaily(addDays(today, 3));
    await jobs.runDaily(addDays(today, 4));
    const fees = await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.findMany({ where: { kind: 'LATE_FEE' } }));
    const net = fees.reduce((s, f) => s + Number(f.amountPaise), 0);
    expect(net).toBe(rupees(120));
  });

  it('the cron endpoint needs the secret', async () => {
    await setup();
    const denied = await t.http().get('/v1/jobs/daily').expect(401);
    expect(denied.body.code).toBe('CRON_UNAUTHORIZED');
    const ok = await t.http().get('/v1/jobs/daily').set('Authorization', 'Bearer test-cron-secret-123456').expect(200);
    expect(ok.body).toMatchObject({ date: today, errors: [] });
  });

  it('FR-10.1 / 10.4 reminder text with amount and UPI ID; the send is logged', async () => {
    const { h, room, tenantId } = await setup();
    const { stay } = await checkIn(h, tenantId, room.id, room.beds[0].id);
    const msg = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RENT_REMINDER', stayId: stay.id }).expect(200);
    expect(msg.body.text).toContain('₹7,000');
    expect(msg.body.text).toContain('asha@okaxis');
    expect(msg.body.url).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);
    await t.http().post('/v1/messages/log').set(h).send({ kind: 'RENT_REMINDER', stayId: stay.id }).expect(201);
    const profile = await t.http().get(`/v1/tenants/${tenantId}`).set(h).expect(200);
    expect(profile.body.currentStay.lastReminderAt).toBeTruthy();
  });
});
