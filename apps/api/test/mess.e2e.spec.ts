import { randomUUID } from 'node:crypto';
import { rupees } from '@pgos/shared';
import { MessService } from '../src/mess/mess.service';
import { bearer, createTestApp, login, resetDb, type TestApp } from './helpers';

/** Mess Manager (MS-1…MS-4): plans, members, cooking count, cards, monthly bills, payments. */
describe('Mess Manager', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(t.prisma);
    process.env.PGOS_TEST_NOW = '2026-12-05T06:00:00+05:30';
  });
  afterAll(async () => {
    delete process.env.PGOS_TEST_NOW;
    await t.app.close();
  });

  async function partner(phone: string, category = 'MESS', businessName = 'Maa Annapurna Mess') {
    await t.http().post('/v1/public/partners/apply').send({ businessName, contactName: 'Sunita Devi', phone, category, city: 'Kota', consent: true }).expect(201);
    const s = await login(t, phone);
    const h = bearer(s.accessToken);
    const id = (await t.http().get('/v1/partner').set(h).expect(200)).body[0].id as string;
    return { h, id, base: `/v1/mess/${id}` };
  }
  const idem = () => ({ 'Idempotency-Key': randomUUID() });

  it('MS-1/MS-2/MS-4: plans, members, cooking count, leave, card punches, payments with receipts', async () => {
    const { h, base } = await partner('9811100001');
    const monthly = (await t.http().post(`${base}/plans`).set(h).send({ name: 'Two meals', kind: 'MONTHLY', pricePaise: rupees(3400), meals: ['DINNER', 'LUNCH'] }).expect(201)).body;
    expect(monthly).toMatchObject({ meals: ['LUNCH', 'DINNER'], mealCount: null });
    const card = (await t.http().post(`${base}/plans`).set(h).send({ name: '30 meal card', kind: 'PACK', pricePaise: rupees(3000), meals: ['LUNCH', 'DINNER'], mealCount: 30 }).expect(201)).body;
    await t.http().post(`${base}/plans`).set(h).send({ name: 'Bad card', kind: 'PACK', pricePaise: rupees(3000), meals: ['LUNCH'] }).expect(400);

    const add = (body: Record<string, unknown>) => t.http().post(`${base}/members`).set(h).set(idem()).send({ startDate: '2026-12-05', ...body }).expect(201);
    await t.http().post(`${base}/members`).set(h).send({ name: 'No key', phone: '9876500000', planId: monthly.id, startDate: '2026-12-05' }).expect(400);
    const rohit = (await add({ name: 'Rohit Sharma', phone: '98765 00123', planId: monthly.id })).body.id;
    const aman = (await add({ name: 'Aman Gupta', phone: '9876500124', planId: card.id })).body.id;
    const priya = (await add({ name: 'Priya Jain', phone: '9876500125', guardianName: 'Ramesh Jain', guardianPhone: '9876500126', planId: monthly.id, pricePaise: rupees(3200) })).body.id;
    await add({ name: 'Later Joiner', phone: '9876500127', planId: monthly.id, startDate: '2026-12-20' });

    let home = (await t.http().get(`${base}/home`).set(h).expect(200)).body;
    expect(home).toMatchObject({ date: '2026-12-05', members: 3, today: { LUNCH: 3, DINNER: 3, BREAKFAST: 0 }, dueCount: 3, duePaise: rupees(3400 + 3000 + 3200) });

    // Leave today (dinner) and tomorrow (both): the counts drop.
    await t.http().put(`${base}/leave`).set(h).send({ memberId: rohit, date: '2026-12-05', meals: ['DINNER'] }).expect(200);
    await t.http().put(`${base}/leave`).set(h).send({ memberId: priya, date: '2026-12-06', meals: ['LUNCH', 'DINNER'] }).expect(200);
    home = (await t.http().get(`${base}/home`).set(h).expect(200)).body;
    expect(home.today).toMatchObject({ LUNCH: 3, DINNER: 2 });
    expect(home.tomorrow).toMatchObject({ LUNCH: 2, DINNER: 2 });
    await t.http().put(`${base}/leave`).set(h).send({ memberId: rohit, date: '2026-12-05', meals: [] }).expect(200);
    expect((await t.http().get(`${base}/home`).set(h).expect(200)).body.today.DINNER).toBe(3);

    // Card punches: once per meal per day, undo puts it back; monthly members are not punched.
    expect((await t.http().put(`${base}/punch`).set(h).send({ memberId: aman, date: '2026-12-05', meal: 'LUNCH', served: true }).expect(200)).body.mealsLeft).toBe(29);
    expect((await t.http().put(`${base}/punch`).set(h).send({ memberId: aman, date: '2026-12-05', meal: 'LUNCH', served: true }).expect(200)).body.mealsLeft).toBe(29);
    expect((await t.http().put(`${base}/punch`).set(h).send({ memberId: aman, date: '2026-12-05', meal: 'DINNER', served: true }).expect(200)).body.mealsLeft).toBe(28);
    expect((await t.http().put(`${base}/punch`).set(h).send({ memberId: aman, date: '2026-12-05', meal: 'DINNER', served: false }).expect(200)).body.mealsLeft).toBe(29);
    await t.http().put(`${base}/punch`).set(h).send({ memberId: rohit, date: '2026-12-05', meal: 'LUNCH', served: true }).expect(400);
    const day = (await t.http().get(`${base}/day?date=2026-12-05`).set(h).expect(200)).body;
    expect(day.members.find((m: { id: string }) => m.id === aman)).toMatchObject({ served: ['LUNCH'], mealsLeft: 29 });

    // Payment: receipt number, WhatsApp texts, balance; a repeated key returns the same receipt.
    const key = randomUUID();
    const pay = { memberId: priya, amountPaise: rupees(3200), method: 'UPI', paidOn: '2026-12-05' };
    const p1 = (await t.http().post(`${base}/payments`).set(h).set({ 'Idempotency-Key': key }).send(pay).expect(201)).body;
    expect(p1).toMatchObject({ receiptNo: 'MAM-00001', balancePaise: 0 });
    expect(decodeURIComponent(p1.whatsappGuardian)).toContain('Hello Ramesh Jain, we received ₹3,200 for Priya Jain at Maa Annapurna Mess. Receipt MAM-00001');
    expect((await t.http().post(`${base}/payments`).set(h).set({ 'Idempotency-Key': key }).send(pay).expect(201)).body.receiptNo).toBe('MAM-00001');
    const p2 = (await t.http().post(`${base}/payments`).set(h).set(idem()).send({ ...pay, memberId: rohit, amountPaise: rupees(2000), method: 'CASH' }).expect(201)).body;
    expect(p2).toMatchObject({ receiptNo: 'MAM-00002', balancePaise: rupees(1400), whatsappGuardian: null });

    const dues = (await t.http().get(`${base}/dues`).set(h).expect(200)).body;
    expect(dues.map((d: { name: string; balancePaise: number }) => [d.name, d.balancePaise])).toEqual([
      ['Aman Gupta', rupees(3000)],
      ['Rohit Sharma', rupees(1400)],
    ]);
    expect(decodeURIComponent(dues[1].whatsapp)).toContain('₹1,400 is pending at Maa Annapurna Mess');

    // Reversal needs a reason; money rows can never be edited in place.
    await t.http().post(`${base}/payments/${p2.id}/reverse`).set(h).send({ reason: '' }).expect(400);
    await t.http().post(`${base}/payments/${p2.id}/reverse`).set(h).send({ reason: 'Entered for the wrong student' }).expect(201);
    await t.http().post(`${base}/payments/${p2.id}/reverse`).set(h).send({ reason: 'Again' }).expect(409);
    const detail = (await t.http().get(`${base}/members/${rohit}`).set(h).expect(200)).body;
    expect(detail.balancePaise).toBe(rupees(3400));
    expect(detail.entries.filter((e: { type: string }) => e.type === 'PAYMENT')).toHaveLength(2);
    await expect(t.prisma.asSystem((tx) => tx.$executeRawUnsafe(`UPDATE mess_payments SET amount_paise = 1`))).rejects.toThrow(/append-only/);

    // Menu for the day, shared as one WhatsApp text.
    await t.http().put(`${base}/menu`).set(h).send({ date: '2026-12-05', meal: 'LUNCH', text: 'Rajma chawal, roti, salad' }).expect(200);
    expect((await t.http().get(`${base}/day?date=2026-12-05`).set(h).expect(200)).body.menuShare).toBe("Maa Annapurna Mess: today's menu (5 Dec 2026)\nLunch: Rajma chawal, roti, salad");
  });

  it('MS-3: monthly bills each month from the start date, stop and reversed months are not billed', async () => {
    const { h, base, id } = await partner('9811100002');
    const plan = (await t.http().post(`${base}/plans`).set(h).send({ name: 'Lunch only', kind: 'MONTHLY', pricePaise: rupees(1800), meals: ['LUNCH'] }).expect(201)).body;
    // Back-dated member: only the month that contains today is billed on joining.
    const a = (await t.http().post(`${base}/members`).set(h).set(idem()).send({ name: 'Old Member', phone: '9876500201', planId: plan.id, startDate: '2026-10-10' }).expect(201)).body.id;
    const b = (await t.http().post(`${base}/members`).set(h).set(idem()).send({ name: 'New Member', phone: '9876500202', planId: plan.id, startDate: '2026-12-05' }).expect(201)).body.id;
    const bills = async (m: string) => (await t.http().get(`${base}/members/${m}`).set(h).expect(200)).body.entries.filter((e: { type: string; reversal: boolean }) => e.type === 'CHARGE' && !e.reversal);
    expect((await bills(a)).map((e: { periodStart: string }) => e.periodStart)).toEqual(['2026-11-10']);

    const mess = t.app.get(MessService);
    expect((await mess.runDaily('2026-12-09')).messBills).toBe(0);
    expect((await mess.runDaily('2026-12-10')).messBills).toBe(1);
    expect((await mess.runDaily('2026-12-10')).messBills).toBe(0);

    // Stop b after 4 January: the month starting 5 January is not billed.
    await t.http().put(`${base}/members/${b}/end`).set(h).send({ endDate: '2027-01-04' }).expect(200);
    const jan = await mess.runDaily('2027-01-10');
    expect(jan.messBills).toBe(1);
    expect((await bills(b)).map((e: { periodStart: string }) => e.periodStart)).toEqual(['2026-12-05']);

    // Reverse a's January bill (holiday): the job does not bill it again.
    const janBill = (await bills(a)).find((e: { periodStart: string }) => e.periodStart === '2027-01-10');
    await t.http().post(`${base}/charges/${janBill.id}/reverse`).set(h).send({ reason: 'Went home for the month' }).expect(201);
    expect((await mess.runDaily('2027-01-11')).messBills).toBe(0);
    process.env.PGOS_TEST_NOW = '2027-01-11T06:00:00+05:30';
    expect((await t.http().get(`${base}/members/${a}`).set(h).expect(200)).body.balancePaise).toBe(rupees(1800 * 2));

    // Plan price change applies from the next bill.
    await t.http().put(`${base}/members/${a}/plan`).set(h).send({ planId: plan.id, pricePaise: rupees(2000) }).expect(200);
    await mess.runDaily('2027-02-10');
    expect((await bills(a)).find((e: { periodStart: string }) => e.periodStart === '2027-02-10').amountPaise).toBe(rupees(2000));

    // Another partner's rows are invisible under RLS.
    const other = await partner('9811100003', 'TIFFIN', 'Dabba Express');
    expect((await t.http().get(`${other.base}/members`).set(other.h).expect(200)).body).toEqual([]);
    const seen = await t.prisma.withPartner(other.id, (tx) => tx.messMember.count());
    expect(seen).toBe(0);
    expect(await t.prisma.withPartner(id, (tx) => tx.messMember.count())).toBe(2);
  });

  it('only the owner of a mess or tiffin business can use it', async () => {
    const { base } = await partner('9811100004');
    const stranger = await login(t, '9811100005');
    await t.http().get(`${base}/home`).set(bearer(stranger.accessToken)).expect(404);
    const laundry = await partner('9811100006', 'LAUNDRY', 'Saaf Kapde');
    await t.http().get(`${laundry.base}/home`).set(laundry.h).expect(400);
  });
});
