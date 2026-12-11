import { randomUUID } from 'node:crypto';
import { rupees } from '@pgos/shared';
import { LaundryService } from '../src/laundry/laundry.service';
import { bearer, createTestApp, login, resetDb, type TestApp } from './helpers';

/** Laundry Manager (LD-1…LD-5): price list, plans with kg quota, orders, ready/delivered, payments. */
describe('Laundry Manager', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(t.prisma);
    process.env.PGOS_TEST_NOW = '2026-12-05T10:00:00+05:30';
  });
  afterAll(async () => {
    delete process.env.PGOS_TEST_NOW;
    await t.app.close();
  });

  async function partner(phone: string, category = 'LAUNDRY', businessName = 'Saaf Kapde Laundry') {
    await t.http().post('/v1/public/partners/apply').send({ businessName, contactName: 'Imran Khan', phone, category, city: 'Kota', consent: true }).expect(201);
    const s = await login(t, phone);
    const h = bearer(s.accessToken);
    const id = (await t.http().get('/v1/partner').set(h).expect(200)).body[0].id as string;
    return { h, id, base: `/v1/laundry/${id}` };
  }
  const idem = () => ({ 'Idempotency-Key': randomUUID() });

  it('LD-1/LD-2/LD-3/LD-5: price list, orders priced with the plan quota, ready → delivered, cancel, payments', async () => {
    const { h, base } = await partner('9811200001');
    const wash = (await t.http().post(`${base}/services`).set(h).send({ name: 'Wash & fold', unit: 'KG', pricePaise: rupees(60) }).expect(201)).body.id;
    const iron = (await t.http().post(`${base}/services`).set(h).send({ name: 'Iron', unit: 'PIECE', pricePaise: rupees(10) }).expect(201)).body.id;
    const plan = (await t.http().post(`${base}/plans`).set(h).send({ name: '12 kg a month', pricePaise: rupees(499), quotaGrams: 12000 }).expect(201)).body;
    await t.http().put(`${base}/settings`).set(h).send({ upiId: 'saaf@upi' }).expect(200);

    const add = (body: Record<string, unknown>) => t.http().post(`${base}/customers`).set(h).set(idem()).send(body).expect(201);
    const aman = (await add({ name: 'Aman Verma', phone: '9876511111', address: 'Sai Shree PG 104', planId: plan.id })).body.id;
    const neha = (await add({ name: 'Neha Jain', phone: '9876522222' })).body.id;

    let c = (await t.http().get(`${base}/customers/${aman}`).set(h).expect(200)).body;
    expect(c).toMatchObject({ onPlan: true, balancePaise: rupees(499), quotaLeftGrams: 12000, periodEnd: '2027-01-04' });

    const order = (customerId: string, items: unknown[], extra: Record<string, unknown> = {}, key = randomUUID()) =>
      t.http().post(`${base}/orders`).set(h).set({ 'Idempotency-Key': key }).send({ customerId, items, pieces: 14, readyBy: '2026-12-07', ...extra });

    // 10 kg on the plan + 4 shirts ironed: only the ironing is billed.
    const key = randomUUID();
    const o1 = (await order(aman, [{ serviceId: wash, qty: 10000 }, { serviceId: iron, qty: 4 }], {}, key).expect(201)).body;
    expect(o1).toMatchObject({ orderNo: '#1', totalPaise: rupees(40), coveredGrams: 10000 });
    expect(decodeURIComponent(o1.whatsapp)).toContain('Saaf Kapde Laundry received your order #1 (14 clothes, 10 kg). Ready by 7 Dec 2026. Amount: ₹40 (10 kg on your plan).');
    expect((await order(aman, [{ serviceId: wash, qty: 10000 }, { serviceId: iron, qty: 4 }], {}, key).expect(201)).body.orderNo).toBe('#1');
    // 3.5 kg more: 2 kg left on the plan, 1.5 kg charged at ₹60.
    const o2 = (await order(aman, [{ serviceId: wash, qty: 3500 }]).expect(201)).body;
    expect(o2).toMatchObject({ orderNo: '#2', totalPaise: rupees(90), coveredGrams: 2000 });
    const o3 = (await order(neha, [{ serviceId: wash, qty: 2500 }], { pieces: 9, readyBy: '2026-12-06' }).expect(201)).body;
    expect(o3.totalPaise).toBe(rupees(150));
    await order(neha, [{ serviceId: wash, qty: 1000 }], { readyBy: '2026-12-01' }).expect(409);
    await order(neha, [{ serviceId: wash, qty: 1000 }, { serviceId: wash, qty: 1000 }]).expect(400);

    c = (await t.http().get(`${base}/customers/${aman}`).set(h).expect(200)).body;
    expect(c).toMatchObject({ balancePaise: rupees(499 + 40 + 90), quotaLeftGrams: 0, openOrders: 2 });

    // Cancel #2: its bill is reversed and the 2 kg go back to the month.
    await t.http().post(`${base}/orders/${o2.id}/cancel`).set(h).send({ reason: 'Weighed wrong' }).expect(201);
    await t.http().post(`${base}/orders/${o2.id}/cancel`).set(h).send({ reason: 'Again' }).expect(409);
    c = (await t.http().get(`${base}/customers/${aman}`).set(h).expect(200)).body;
    expect(c).toMatchObject({ balancePaise: rupees(499 + 40), quotaLeftGrams: 2000 });
    await t.http().put(`${base}/orders/${o2.id}/status`).set(h).send({ status: 'READY' }).expect(400);

    // Two days later: Neha's order is late until marked ready; ready message carries the due and UPI.
    process.env.PGOS_TEST_NOW = '2026-12-07T10:00:00+05:30';
    let home = (await t.http().get(`${base}/home`).set(h).expect(200)).body;
    expect(home).toMatchObject({ received: 2, ready: 0, late: 1, customers: 2, onPlan: 1, dueCount: 2, duePaise: rupees(539 + 150) });
    const ready = (await t.http().put(`${base}/orders/${o3.id}/status`).set(h).send({ status: 'READY' }).expect(200)).body;
    expect(decodeURIComponent(ready.whatsapp)).toBe(
      `https://wa.me/919876522222?text=Hi Neha Jain, Saaf Kapde Laundry: your order #3 (9 clothes) is ready. Due: ₹150. UPI: saaf@upi. Thank you!`,
    );
    const readyList = (await t.http().get(`${base}/orders?status=READY`).set(h).expect(200)).body;
    expect(readyList.map((o: { orderNo: string }) => o.orderNo)).toEqual(['#3']);
    await t.http().put(`${base}/orders/${o3.id}/status`).set(h).send({ status: 'DELIVERED' }).expect(200);
    home = (await t.http().get(`${base}/home`).set(h).expect(200)).body;
    expect(home).toMatchObject({ received: 1, ready: 0, late: 0, deliveredToday: 1 });

    // Payment with receipt; dues list; reversal rules; append-only ledger.
    const p = (await t.http().post(`${base}/payments`).set(h).set(idem()).send({ customerId: neha, amountPaise: rupees(150), method: 'UPI', paidOn: '2026-12-07' }).expect(201)).body;
    expect(p).toMatchObject({ receiptNo: 'SKL-00001', balancePaise: 0 });
    const dues = (await t.http().get(`${base}/dues`).set(h).expect(200)).body;
    expect(dues.map((d: { name: string; balancePaise: number }) => [d.name, d.balancePaise])).toEqual([['Aman Verma', rupees(539)]]);
    const detail = (await t.http().get(`${base}/customers/${aman}`).set(h).expect(200)).body;
    const orderCharge = detail.entries.find((e: { kind?: string; reversal: boolean; reversed: boolean }) => e.kind === 'ORDER' && !e.reversal && !e.reversed);
    expect(orderCharge.orderNo).toBe('#1');
    await t.http().post(`${base}/charges/${orderCharge.id}/reverse`).set(h).send({ reason: 'No' }).expect(400);
    await t.http().post(`${base}/payments/${p.id}/reverse`).set(h).send({ reason: 'Bounced UPI' }).expect(201);
    await t.http().post(`${base}/payments/${p.id}/reverse`).set(h).send({ reason: 'Bounced UPI' }).expect(409);
    await expect(t.prisma.asSystem((tx) => tx.$executeRawUnsafe(`UPDATE laundry_payments SET amount_paise = 1`))).rejects.toThrow();
  });

  it('LD-4: plan bills monthly, change from next bill, stop and restart, RLS isolation', async () => {
    const { h, id, base } = await partner('9811200002');
    const plan = (await t.http().post(`${base}/plans`).set(h).send({ name: '12 kg', pricePaise: rupees(499), quotaGrams: 12000 }).expect(201)).body;
    const big = (await t.http().post(`${base}/plans`).set(h).send({ name: '25 kg', pricePaise: rupees(899), quotaGrams: 25000 }).expect(201)).body;
    const cid = (await t.http().post(`${base}/customers`).set(h).set(idem()).send({ name: 'Rohit', phone: '9876533333', planId: plan.id }).expect(201)).body.id;

    const svc = t.app.get(LaundryService);
    expect((await svc.runDaily('2026-12-20')).laundryBills).toBe(0);
    expect((await svc.runDaily('2027-01-05')).laundryBills).toBe(1);
    expect((await svc.runDaily('2027-01-05')).laundryBills).toBe(0);

    process.env.PGOS_TEST_NOW = '2027-01-10T10:00:00+05:30';
    await t.http().put(`${base}/customers/${cid}/plan`).set(h).send({ planId: big.id }).expect(200);
    let c = (await t.http().get(`${base}/customers/${cid}`).set(h).expect(200)).body;
    expect(c).toMatchObject({ balancePaise: rupees(998), quotaLeftGrams: 25000 }); // quota follows the plan now; bill from next month
    expect((await svc.runDaily('2027-02-05')).laundryBills).toBe(1);

    process.env.PGOS_TEST_NOW = '2027-02-10T10:00:00+05:30';
    c = (await t.http().get(`${base}/customers/${cid}`).set(h).expect(200)).body;
    expect(c.balancePaise).toBe(rupees(998 + 899));
    // Reverse February: no quota this month, and it is not billed again.
    const feb = c.entries.find((e: { periodStart?: string }) => e.periodStart === '2027-02-05');
    await t.http().post(`${base}/charges/${feb.id}/reverse`).set(h).send({ reason: 'Away in February' }).expect(201);
    c = (await t.http().get(`${base}/customers/${cid}`).set(h).expect(200)).body;
    expect(c).toMatchObject({ balancePaise: rupees(998), quotaLeftGrams: null });

    // Stop: no more bills. Restart later: billed from the restart day.
    await t.http().put(`${base}/customers/${cid}/plan`).set(h).send({ planId: null }).expect(200);
    expect((await svc.runDaily('2027-03-05')).laundryBills).toBe(0);
    process.env.PGOS_TEST_NOW = '2027-03-20T10:00:00+05:30';
    await t.http().put(`${base}/customers/${cid}/plan`).set(h).send({ planId: plan.id, pricePaise: rupees(450) }).expect(200);
    c = (await t.http().get(`${base}/customers/${cid}`).set(h).expect(200)).body;
    expect(c).toMatchObject({ onPlan: true, planStart: '2027-03-20', balancePaise: rupees(998 + 450), quotaLeftGrams: 12000, periodEnd: '2027-04-19' });

    // Another laundry cannot see this one's data; a mess cannot use the laundry app.
    const other = await partner('9811200003', 'LAUNDRY', 'Fresh Fold');
    await t.http().get(`/v1/laundry/${id}/home`).set(other.h).expect(404);
    await t.http().get(`${other.base}/customers/${cid}`).set(other.h).expect(404);
    const mess = await partner('9811200004', 'MESS', 'Some Mess');
    await t.http().get(`/v1/laundry/${mess.id}/home`).set(mess.h).expect(400);
  });
});
