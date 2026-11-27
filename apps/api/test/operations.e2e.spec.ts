import { rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { NightSummaryService, type PushMessage } from '../src/operations/night-summary.service';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

describe('Week 5: check-out, expenses, reports, activity, night summary', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  const today = todayIST();
  const month = today.slice(0, 7);
  const key = () => ({ 'Idempotency-Key': randomUUID() });

  async function setup() {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '101', sharing: 2, billingMode: 'BED', rentPaise: rupees(7000) }] });
    const h = bearer(owner.token);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const room = grid.body.rooms[0];
    const tenant = await t.http().post('/v1/tenants').set(h).send({ name: 'Ravi Kumar', phone: '9000000001' }).expect(201);
    const ci = await t
      .http()
      .post('/v1/stays')
      .set(h)
      .set(key())
      .send({ tenantId: tenant.body.id, roomId: room.id, bedId: room.beds[0].id, checkInDate: today, rentPaise: rupees(7000) })
      .expect(201);
    return { owner, h, room, stayId: ci.body.stay.id as string, tenantId: tenant.body.id as string };
  }

  async function addManager(owner: { propertyId: string }, h: Record<string, string>, limit: number | null = null) {
    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId], expenseLimitPaise: limit }).expect(201);
    const m = await login(t, '9123456789');
    return { m: bearer(m.accessToken), userId: m.user.id };
  }

  it('acceptance: check-out with ₹7,000 deposit, ₹1,500 dues and a ₹500 damage shows a ₹5,000 refund and closes the stay', async () => {
    const { owner, h, stayId, tenantId } = await setup();
    await t.http().post('/v1/payments').set(h).set(key()).send({ stayId, amountPaise: rupees(7000), method: 'CASH', purpose: 'DEPOSIT' }).expect(201);
    await t.http().post('/v1/payments').set(h).set(key()).send({ stayId, amountPaise: rupees(5500), method: 'UPI' }).expect(201);

    const preview = await t.http().get(`/v1/stays/${stayId}/settlement-preview?checkoutDate=${today}`).set(h).expect(200);
    expect(preview.body).toMatchObject({ depositHeldPaise: rupees(7000), pendingDuesPaise: rupees(1500), shortNoticeDays: 30 });
    expect(preview.body.deductions).toEqual([{ kind: 'SHORT_NOTICE', note: 'Short notice: 30 days', amountPaise: rupees(7000) }]);

    // The Owner edits the proposal: waive short notice, add the damage.
    const res = await t
      .http()
      .post(`/v1/stays/${stayId}/checkout`)
      .set(h)
      .set(key())
      .send({ checkoutDate: today, deductions: [{ kind: 'DAMAGE', note: 'Broken chair', amountPaise: rupees(500) }], refundMethod: 'UPI' })
      .expect(201);
    expect(res.body).toMatchObject({ depositRefundPaise: rupees(5000), depositAdjustPaise: rupees(2000), remainingDuesPaise: 0, balanceAfterPaise: 0 });
    expect(res.body.whatsapp.text).toContain('₹5,000');

    const profile = await t.http().get(`/v1/tenants/${tenantId}`).set(h).expect(200);
    expect(profile.body.status).toBe('PAST');
    expect(profile.body.currentStay).toBeNull();
    expect(profile.body.history[0]).toMatchObject({ status: 'CLOSED', checkOutDate: today });
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    expect(grid.body.rooms[0].beds[0].occupancy).toBe('VACANT');

    const deposit = await t.http().get(`/v1/stays/${stayId}/deposit`).set(h).expect(200);
    expect(deposit.body.heldPaise).toBe(0);
    // Deposit adjustments are not income.
    const dash = await t.http().get('/v1/dashboard/today').set(h).expect(200);
    expect(dash.body.money.collectedPaise).toBe(rupees(5500));
    const ledger = await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.findMany({ where: { kind: 'EXTRA' } }));
    expect(ledger.map((c) => c.note)).toEqual(['Damage: Broken chair']);

    const again = await t.http().post(`/v1/stays/${stayId}/checkout`).set(h).set(key()).send({ checkoutDate: today }).expect(409);
    expect(again.body.code).toBe('STAY_NOT_ACTIVE');
  });

  it('§6.5 a negative result stays on the tenant as dues after the stay closes', async () => {
    const { h, stayId } = await setup();
    await t.http().post('/v1/payments').set(h).set(key()).send({ stayId, amountPaise: rupees(1000), method: 'CASH', purpose: 'DEPOSIT' }).expect(201);
    const res = await t.http().post(`/v1/stays/${stayId}/checkout`).set(h).set(key()).send({ checkoutDate: today, deductions: [] }).expect(201);
    expect(res.body).toMatchObject({ depositAdjustPaise: rupees(1000), depositRefundPaise: 0, remainingDuesPaise: rupees(6000), balanceAfterPaise: rupees(6000) });
    const dues = await t.http().get('/v1/dues').set(h).expect(200);
    expect(dues.body[0]).toMatchObject({ stayStatus: 'CLOSED', duesPaise: rupees(6000) });
  });

  it('§2 a Manager prepares the check-out; only the Owner confirms the refund', async () => {
    const { owner, h, stayId } = await setup();
    const { m } = await addManager(owner, h);
    await t.http().get(`/v1/stays/${stayId}/settlement-preview?checkoutDate=${today}`).set(m).expect(200);
    const denied = await t.http().post(`/v1/stays/${stayId}/checkout`).set(m).set(key()).send({ checkoutDate: today }).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('FR-7.2 a Manager expense above the limit needs approval and counts only after it', async () => {
    const { owner, h } = await setup();
    const { m } = await addManager(owner, h, rupees(2000));
    const base = { propertyId: owner.propertyId, category: 'MAINTENANCE', spentOn: today, method: 'CASH' };
    const small = await t.http().post('/v1/expenses').set(m).set(key()).send({ ...base, amountPaise: rupees(1500), note: 'Tap repair' }).expect(201);
    expect(small.body.status).toBe('APPROVED');
    const big = await t.http().post('/v1/expenses').set(m).set(key()).send({ ...base, amountPaise: rupees(3000), note: 'Geyser' }).expect(201);
    expect(big.body.status).toBe('NEEDS_APPROVAL');

    let list = await t.http().get(`/v1/expenses?month=${month}`).set(h).expect(200);
    expect(list.body).toMatchObject({ totalPaise: rupees(1500), pendingApproval: 1, byCategory: [{ category: 'MAINTENANCE', amountPaise: rupees(1500) }] });
    const dash1 = await t.http().get('/v1/dashboard/today').set(h).expect(200);
    expect(dash1.body.actions.expensesAwaitingApproval).toBe(1);

    await t.http().post(`/v1/expenses/${big.body.id}/approve`).set(m).send({ approve: true }).expect(403);
    await t.http().post(`/v1/expenses/${big.body.id}/approve`).set(h).send({ approve: true }).expect(200);
    list = await t.http().get(`/v1/expenses?month=${month}`).set(h).expect(200);
    expect(list.body.totalPaise).toBe(rupees(4500));

    // Owner reverses with a reason; the total drops back.
    await t.http().post(`/v1/expenses/${small.body.id}/reverse`).set(h).send({ reason: 'Paid by landlord' }).expect(200);
    list = await t.http().get(`/v1/expenses?month=${month}`).set(h).expect(200);
    expect(list.body.totalPaise).toBe(rupees(3000));
  });

  it('FR-9.1 monthly report: billed, collected, outstanding, expenses, profit, deposits; Managers see no profit', async () => {
    const { owner, h, stayId } = await setup();
    await t.http().post('/v1/payments').set(h).set(key()).send({ stayId, amountPaise: rupees(4000), method: 'UPI' }).expect(201);
    await t.http().post('/v1/payments').set(h).set(key()).send({ stayId, amountPaise: rupees(7000), method: 'CASH', purpose: 'DEPOSIT' }).expect(201);
    await t.http().post('/v1/expenses').set(h).set(key()).send({ propertyId: owner.propertyId, category: 'ELECTRICITY', amountPaise: rupees(1200), spentOn: today, method: 'UPI' }).expect(201);

    const r = await t.http().get(`/v1/reports/monthly?month=${month}`).set(h).expect(200);
    expect(r.body).toMatchObject({
      billedPaise: rupees(7000),
      collectedPaise: rupees(4000),
      outstandingPaise: rupees(3000),
      expensesPaise: rupees(1200),
      profitPaise: rupees(2800),
      depositsHeldPaise: rupees(7000),
      collectedByMethod: [{ method: 'UPI', amountPaise: rupees(4000) }],
      occupancy: { occupiedBeds: 1, activeBeds: 2 },
    });

    const { m } = await addManager(owner, h);
    const mr = await t.http().get(`/v1/reports/monthly?month=${month}`).set(m).expect(200);
    expect(mr.body).toMatchObject({ collectedPaise: rupees(4000), outstandingPaise: rupees(3000), expensesPaise: null, profitPaise: null, expensesByCategory: null });

    const occ = await t.http().get('/v1/reports/occupancy').set(h).expect(200);
    expect(occ.body.months).toHaveLength(6);
    expect(occ.body.months[5]).toMatchObject({ month, occupancyPct: 50 });
  });

  it('FR-9.5 the PDF link opens without login and serves a PDF', async () => {
    const { h } = await setup();
    const link = await t.http().get(`/v1/reports/monthly/pdf-link?month=${month}`).set(h).expect(200);
    const path = new URL(link.body.url).pathname;
    const pdf = await t.http().get(path).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    await t.http().get('/v1/reports/pdf/not-a-token').expect(401);
  });

  it('FR-11.2 Activity: the Owner sees everyone; a Manager sees only their own actions', async () => {
    const { owner, h, stayId } = await setup();
    const { m, userId } = await addManager(owner, h);
    await t.http().post('/v1/payments').set(m).set(key()).send({ stayId, amountPaise: rupees(1000), method: 'CASH' }).expect(201);
    const all = await t.http().get('/v1/audit').set(h).expect(200);
    expect(all.body.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(['payment.create', 'stay.checkIn', 'tenant.create', 'invite.create']));
    const pay = all.body.find((a: { action: string }) => a.action === 'payment.create');
    expect(pay).toMatchObject({ actorUserId: userId, amountPaise: rupees(1000) });
    const mine = await t.http().get('/v1/audit').set(m).expect(200);
    expect(new Set(mine.body.map((a: { actorUserId: string }) => a.actorUserId))).toEqual(new Set([userId]));
    const byUser = await t.http().get(`/v1/audit?userId=${userId}&entity=payments`).set(h).expect(200);
    expect(byUser.body).toHaveLength(1);
  });

  it('FR-8.4 night summary: collection by person, expenses and tomorrow\'s dues to each Owner device', async () => {
    const { owner, h, stayId } = await setup();
    const { m } = await addManager(owner, h);
    await t.http().post('/v1/payments').set(m).set(key()).send({ stayId, amountPaise: rupees(2000), method: 'CASH' }).expect(201);
    await t.http().post('/v1/me/push-token').set(h).send({ token: 'ExponentPushToken[test-owner-device]' }).expect(204);
    const sent: PushMessage[] = [];
    const result = await t.app.get(NightSummaryService).run(async (msgs) => {
      sent.push(...msgs);
    });
    expect(result.sent).toBe(1);
    expect(sent[0]).toMatchObject({ to: 'ExponentPushToken[test-owner-device]', title: "Today's summary" });
    expect(sent[0]!.body).toContain('Collected ₹2,000');
    expect(sent[0]!.body).toContain('Expenses ₹0');
    const denied = await t.http().get('/v1/jobs/night').expect(401);
    expect(denied.body.code).toBe('CRON_UNAUTHORIZED');
  });
});
