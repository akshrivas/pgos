/**
 * Pilot simulation: one real-looking PG run end to end through the API, day
 * by day for ~10 weeks, with the business clock moved forward (PGOS_TEST_NOW).
 *
 * The test keeps its own independent model of the money (every payment,
 * expense and deposit it makes) and after every simulated day checks the
 * system against that model and against its own invariants:
 *  - each tenant's balance = Σ charges − Σ DUES payments, and the ledger,
 *    dues list and Today dashboard agree (acceptance §10.2)
 *  - payment_allocations equals the FIFO replay
 *  - rent is charged once per period, with no gaps, up to 3 days ahead
 *  - receipt numbers are gap-free per property
 *  - collected income never includes deposits; deposits held match the model
 *  - expenses count only once approved; occupancy matches the active stays
 * At each month end the monthly report is checked against the model.
 *
 * Set SIM_REPORT=/path/file.md to write a day-by-day log.
 */
import { addDays, daysInclusive, formatINR, istStartOfDay, monthRange, rupees, type LocalDate } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { JobsService } from '../src/money/jobs.service';
import { NightSummaryService, type PushMessage } from '../src/operations/night-summary.service';
import { bearer, createTestApp, login, resetDb, type TestApp } from './helpers';

jest.setTimeout(15 * 60 * 1000);

type H = Record<string, string>;
type Profile = 'onTime' | 'late' | 'partial' | 'cash' | 'advance';

interface SimTenant {
  name: string;
  phone: string;
  profile: Profile;
  stayId?: string;
  tenantId?: string;
  beds: number; // beds held (2 for the whole-room stay)
  active: boolean;
  partialFor?: string; // due date already half-paid
  advanced?: boolean;
}

interface ModelPayment {
  amountPaise: number;
  purpose: 'DUES' | 'DEPOSIT';
  method: string;
  on: LocalDate;
}

const START: LocalDate = '2027-01-05';
const DAYS = 72;

describe('Pilot simulation: Sai Shree PG, 7 rooms / 20 beds, ~10 weeks', () => {
  let t: TestApp;
  const log: string[] = [];
  let checks = 0;
  let day: LocalDate = START;

  // ── Independent model ──
  const modelPayments: ModelPayment[] = [];
  const modelExpenses: { amountPaise: number; on: LocalDate; approved: boolean; id: string }[] = [];
  let modelDepositHeld = 0;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
  });
  afterAll(async () => {
    delete process.env.PGOS_TEST_NOW;
    if (process.env.SIM_REPORT) writeFileSync(process.env.SIM_REPORT, log.join('\n') + '\n');
    await t.app.close();
  });

  /** Move the business clock to `d` at `hour` IST. */
  function setDay(d: LocalDate, hour = 10) {
    day = d;
    process.env.PGOS_TEST_NOW = new Date(istStartOfDay(d).getTime() + hour * 3600_000).toISOString();
  }
  const note = (s: string) => log.push(`- ${s}`);
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  function check(cond: unknown, msg: string): void {
    checks++;
    if (!cond) throw new Error(`[${day}] ${msg}`);
  }

  async function pay(h: H, stayId: string, amountPaise: number, method: string, purpose: 'DUES' | 'DEPOSIT' = 'DUES', receivedOn?: LocalDate, key = randomUUID()) {
    const res = await t.http().post('/v1/payments').set(h).set('Idempotency-Key', key).send({ stayId, amountPaise, method, purpose, receivedOn });
    check(res.status === 201, `payment failed: ${res.status} ${JSON.stringify(res.body)}`);
    const on = receivedOn ?? day;
    modelPayments.push({ amountPaise, purpose, method, on });
    if (purpose === 'DEPOSIT') modelDepositHeld += amountPaise;
    return res.body as { payment: { id: string; receiptNo: string }; balancePaise: number };
  }

  it('runs the PG from sign-up through two rent cycles', async () => {
    setDay(START, 9);
    log.push(`# Pilot simulation: Sai Shree PG`, '', `Start ${START}, ${DAYS} days.`, '', `## ${START} · Onboarding`);

    // ── Sign-up and setup (FR-1, FR-2, acceptance: 7 rooms / 20 beds) ──
    const owner = await login(t, '9876500001');
    const onboard = await t
      .http()
      .post('/v1/onboarding')
      .set(bearer(owner.accessToken))
      .send({
        name: 'Asha Sharma',
        language: 'en',
        orgName: 'Sharma Residences',
        property: { name: 'Sai Shree PG', genderType: 'BOYS', upiId: 'asha@okaxis', address: '12 MG Road', city: 'Pune' },
        rooms: [
          { from: '101', to: '104', sharing: 3, billingMode: 'BED', rentPaise: rupees(6500), floorLabel: '1st' },
          { from: '201', to: '202', sharing: 3, billingMode: 'BED', rentPaise: rupees(7000), floorLabel: '2nd', amenities: ['AC'] },
          { from: '203', to: '203', sharing: 2, billingMode: 'ROOM', rentPaise: rupees(13000), floorLabel: '2nd', amenities: ['AC', 'Attached bath'] },
        ],
      })
      .expect(201);
    const O: H = bearer(onboard.body.accessToken);
    const propertyId: string = onboard.body.property.id;
    await t.http().patch(`/v1/properties/${propertyId}/settings`).set(O).send({ graceDays: 3, lateFee: { type: 'FLAT', amountPaise: rupees(200) } }).expect(200);
    let grid = await t.http().get(`/v1/properties/${propertyId}/rooms`).set(O).expect(200);
    check(grid.body.rooms.length === 7 && grid.body.occupancy.totalBeds === 20, '7 rooms / 20 beds created');
    note('Owner signed up with OTP, created Sai Shree PG: 7 rooms, 20 beds (18 by bed, room 203 let whole), grace 3 days, flat late fee ₹200.');

    await t.http().post('/v1/org/invites').set(O).send({ phone: '9876500002', propertyIds: [propertyId], expenseLimitPaise: rupees(2000) }).expect(201);
    const mgr = await login(t, '9876500002');
    const M: H = bearer(mgr.accessToken);
    check(mgr.memberships[0]?.role === 'MANAGER', 'manager joined');
    note('Invited manager Ramesh (expense limit ₹2,000); he logged in with OTP.');

    // ── Activation: 14 existing tenants with back-dated check-ins ──
    const beds: { roomId: string; bedId: string | null; rent: number; label: string }[] = [];
    for (const room of grid.body.rooms) {
      if (room.billingMode === 'ROOM') beds.push({ roomId: room.id, bedId: null, rent: room.roomRentPaise, label: room.number });
      else for (const b of room.beds) beds.push({ roomId: room.id, bedId: b.id, rent: b.bedRentPaise, label: `${room.number}-${b.label}` });
    }
    const profiles: Profile[] = ['onTime', 'onTime', 'late', 'partial', 'onTime', 'cash', 'advance', 'onTime', 'late', 'cash', 'onTime', 'partial', 'onTime'];
    const tenants: SimTenant[] = [];
    // 13 bed tenants on the first 13 beds + 1 whole-room tenant in 203.
    const order = [...beds.filter((b) => b.bedId).slice(0, 13), beds.find((b) => !b.bedId)!];
    for (let i = 0; i < order.length; i++) {
      const bed = order[i]!;
      const name = ['Ravi Kumar', 'Sunil Rao', 'Amit Verma', 'Deepak Singh', 'Vikas Yadav', 'Rohit Jain', 'Karan Mehta', 'Arjun Nair', 'Manish Gupta', 'Nikhil Joshi', 'Pranav Das', 'Sahil Khan', 'Tarun Bose', 'Aditya & Neel'][i]!;
      const st: SimTenant = { name, phone: `98100000${String(10 + i)}`, profile: bed.bedId ? profiles[i]! : 'onTime', beds: bed.bedId ? 1 : 2, active: true };
      const body: Record<string, unknown> = { name, phone: st.phone };
      if (i % 3 === 0) body.id = { type: 'AADHAAR', number: `2345 6789 ${String(1000 + i)}`, consent: true };
      const tn = await t.http().post('/v1/tenants').set(O).send(body).expect(201);
      st.tenantId = tn.body.id;
      const checkIn = addDays(START, -(20 + i * 11));
      const ci = await t
        .http()
        .post('/v1/stays')
        .set(O)
        .set('Idempotency-Key', randomUUID())
        .send({ tenantId: st.tenantId, roomId: bed.roomId, bedId: bed.bedId, checkInDate: checkIn, rentPaise: bed.rent, otherOccupants: bed.bedId ? [] : ['Neel'] })
        .expect(201);
      // Billing starts from the period that contains today; only tenants whose first period is over are 'back-dated'.
      check(ci.body.firstCharge.backdated === (ci.body.firstCharge.periodStart > checkIn), `${name}: back-dated flag matches the period`);
      check(ci.body.firstCharge.periodStart <= START && ci.body.firstCharge.periodEnd >= START, `${name}: first charge covers today`);
      st.stayId = ci.body.stay.id;
      // Deposit taken at check-in (recorded now, dated then), and this period's rent already paid by half of them.
      await pay(O, st.stayId!, bed.rent, 'CASH', 'DEPOSIT', checkIn);
      if (i % 2 === 0 && ci.body.firstCharge.dueDate <= START) await pay(O, st.stayId!, bed.rent, 'UPI', 'DUES', ci.body.firstCharge.dueDate);
      tenants.push(st);
    }
    grid = await t.http().get(`/v1/properties/${propertyId}/rooms`).set(O).expect(200);
    check(grid.body.occupancy.occupiedBeds === 15 && grid.body.occupancy.vacantBeds === 5, `activation occupancy 15/20 (got ${grid.body.occupancy.occupiedBeds})`);
    note(`Activation: entered 14 existing tenants (13 beds + room 203 whole) with past check-in dates, 5 with Aadhaar + consent; deposits recorded; 7 had already paid this period. Occupancy 15/20.`);

    // Manager must not do Owner-only things (§2).
    const p0 = await t.http().get('/v1/payments').set(O).expect(200);
    check((await t.http().post(`/v1/payments/${p0.body[0].id}/reverse`).set(M).send({ reason: 'test' })).status === 403, 'manager cannot reverse');
    check((await t.http().post(`/v1/stays/${tenants[0]!.stayId}/charges`).set(M).send({ kind: 'DISCOUNT', amountPaise: 100, dueDate: START, note: 'try' })).status === 403, 'manager cannot discount');
    check((await t.http().get(`/v1/reports/monthly?month=${START.slice(0, 7)}`).set(M).expect(200)).body.profitPaise === null, 'manager sees no profit');
    note('Checked: the manager cannot reverse payments, give discounts or see profit.');

    const jobs = t.app.get(JobsService);
    const night = t.app.get(NightSummaryService);
    await t.http().post('/v1/me/push-token').set(O).send({ token: 'ExponentPushToken[owner-phone]' }).expect(204);
    const vacant = () => beds.filter((b) => !tenants.some((x) => x.active && (x as SimTenant & { bed?: string }).stayId && false) && b.bedId);

    // Events by day offset.
    const events: Record<number, () => Promise<void>> = {
      1: async () => {
        const e = await t.http().post('/v1/expenses').set(O).set('Idempotency-Key', randomUUID()).send({ propertyId, category: 'ELECTRICITY', amountPaise: rupees(4800), spentOn: day, method: 'UPI', note: 'MSEB bill' }).expect(201);
        modelExpenses.push({ amountPaise: rupees(4800), on: day, approved: true, id: e.body.id });
        note('Owner paid the electricity bill ₹4,800.');
      },
      3: async () => {
        const st = tenants.find((x) => x.profile === 'advance')!;
        await pay(O, st.stayId!, rupees(13000), 'BANK');
        st.advanced = true;
        note(`${st.name} paid ₹13,000 in advance by bank transfer.`);
      },
      6: async () => {
        // A network retry: the same payment sent twice with one key is recorded once.
        const st = tenants[1]!;
        const key = randomUUID();
        const a = await t.http().post('/v1/payments').set(O).set('Idempotency-Key', key).send({ stayId: st.stayId, amountPaise: rupees(500), method: 'UPI' }).expect(201);
        const b = await t.http().post('/v1/payments').set(O).set('Idempotency-Key', key).send({ stayId: st.stayId, amountPaise: rupees(500), method: 'UPI' }).expect(201);
        check(a.body.payment.id === b.body.payment.id, 'retried payment recorded once');
        modelPayments.push({ amountPaise: rupees(500), purpose: 'DUES', method: 'UPI', on: day });
        note(`${st.name} paid ₹500 by UPI; the app retried the save and it was still recorded once.`);
      },
      8: async () => {
        const free = (await t.http().get(`/v1/properties/${propertyId}/rooms`).set(O)).body.rooms.flatMap((r: { id: string; billingMode: string; beds: { id: string; occupancy: string; bedRentPaise: number }[] }) =>
          r.billingMode === 'BED' ? r.beds.filter((b) => b.occupancy === 'VACANT').map((b) => ({ roomId: r.id, bedId: b.id, rent: b.bedRentPaise })) : [],
        );
        const bed = free[0];
        const tn = await t.http().post('/v1/tenants').set(M).send({ name: 'Harsh Patel', phone: '9810000099', id: { type: 'PAN', number: 'ABCDE1234F', consent: true } }).expect(201);
        const ci = await t.http().post('/v1/stays').set(M).set('Idempotency-Key', randomUUID()).send({ tenantId: tn.body.id, roomId: bed.roomId, bedId: bed.bedId, checkInDate: day, rentPaise: bed.rent }).expect(201);
        check(ci.body.firstCharge.periodStart === day && ci.body.firstCharge.amountPaise === bed.rent, 'walk-in billed from today at full rent');
        const st: SimTenant = { name: 'Harsh Patel', phone: '9810000099', profile: 'onTime', stayId: ci.body.stay.id, tenantId: tn.body.id, beds: 1, active: true };
        tenants.push(st);
        await pay(M, st.stayId!, bed.rent, 'CASH', 'DEPOSIT');
        note(`Walk-in: manager checked in Harsh Patel (PAN + consent) at ${formatINR(bed.rent)}, took the deposit in cash.`);
      },
      10: async () => {
        const e = await t.http().post('/v1/expenses').set(M).set('Idempotency-Key', randomUUID()).send({ propertyId, category: 'MAINTENANCE', amountPaise: rupees(1500), spentOn: day, method: 'CASH', note: 'Plumber' }).expect(201);
        check(e.body.status === 'APPROVED', 'manager expense under limit is approved');
        modelExpenses.push({ amountPaise: rupees(1500), on: day, approved: true, id: e.body.id });
        note('Manager spent ₹1,500 on a plumber (within his limit).');
      },
      12: async () => {
        const e = await t.http().post('/v1/expenses').set(M).set('Idempotency-Key', randomUUID()).send({ propertyId, category: 'MAINTENANCE', amountPaise: rupees(3500), spentOn: day, method: 'CASH', note: 'Geyser repair' }).expect(201);
        check(e.body.status === 'NEEDS_APPROVAL', 'manager expense over limit needs approval');
        modelExpenses.push({ amountPaise: rupees(3500), on: day, approved: false, id: e.body.id });
        note('Manager spent ₹3,500 on a geyser: above his limit, waiting for approval.');
      },
      13: async () => {
        const pending = modelExpenses.find((x) => !x.approved)!;
        await t.http().post(`/v1/expenses/${pending.id}/approve`).set(O).send({ approve: true }).expect(200);
        pending.approved = true;
        note('Owner approved the geyser expense.');
      },
      15: async () => {
        const e = await t.http().post('/v1/expenses').set(O).set('Idempotency-Key', randomUUID()).send({ propertyId, category: 'INTERNET', amountPaise: rupees(999), spentOn: day, method: 'UPI' }).expect(201);
        modelExpenses.push({ amountPaise: rupees(999), on: day, approved: true, id: e.body.id });
        // Entered by mistake and reversed.
        const wrong = await t.http().post('/v1/expenses').set(O).set('Idempotency-Key', randomUUID()).send({ propertyId, category: 'FOOD', amountPaise: rupees(2500), spentOn: day, method: 'CASH' }).expect(201);
        modelExpenses.push({ amountPaise: rupees(2500), on: day, approved: true, id: wrong.body.id });
        await t.http().post(`/v1/expenses/${wrong.body.id}/reverse`).set(O).send({ reason: 'Wrong entry' }).expect(200);
        modelExpenses.push({ amountPaise: -rupees(2500), on: day, approved: true, id: 'rev' });
        note('Owner paid internet ₹999; entered a ₹2,500 food expense by mistake and reversed it.');
      },
      20: async () => {
        const st = tenants[0]!;
        const free = (await t.http().get(`/v1/properties/${propertyId}/rooms`).set(O)).body.rooms
          .filter((r: { number: string }) => r.number.startsWith('20'))
          .flatMap((r: { id: string; billingMode: string; beds: { id: string; occupancy: string }[] }) => (r.billingMode === 'BED' ? r.beds.filter((b) => b.occupancy === 'VACANT').map((b) => ({ roomId: r.id, bedId: b.id })) : []));
        const res = await t.http().post(`/v1/stays/${st.stayId}/transfer`).set(O).send({ roomId: free[0].roomId, bedId: free[0].bedId, date: day }).expect(200);
        check(res.body.adjustment && res.body.adjustment.type === 'EXTRA', 'transfer to dearer bed charges the difference');
        note(`${st.name} moved to an AC bed on the 2nd floor; ${formatINR(res.body.adjustment.amountPaise)} charged for the rest of the month.`);
      },
      25: async () => {
        const st = tenants[4]!;
        const ledger = await t.http().get(`/v1/tenants/${st.tenantId}`).set(O).expect(200);
        const lastEnd = ledger.body.currentStay.ledger.filter((e: { kind: string; periodEnd?: string }) => e.kind === 'RENT' && e.periodEnd).map((e: { periodEnd: string }) => e.periodEnd).sort().pop();
        await t.http().post(`/v1/stays/${st.stayId}/rent-change`).set(O).send({ rentPaise: rupees(7000), effectiveDate: addDays(lastEnd, 1) }).expect(200);
        note(`${st.name}'s rent raised to ₹7,000 from ${addDays(lastEnd, 1)} (next period).`);
      },
      28: async () => {
        // Waive one late fee (§6.3).
        const fees = await t.prisma.asSystem((tx) => tx.charge.findMany({ where: { kind: 'LATE_FEE', reversesChargeId: null }, include: { reversedBy: true } }));
        const fee = fees.find((f) => f.reversedBy.length === 0);
        if (fee) {
          await t.http().post(`/v1/charges/${fee.id}/reverse`).set(O).send({ reason: 'First delay, waived' }).expect(200);
          note('Owner waived one late fee.');
        }
      },
      30: async () => {
        const st = tenants[8]!;
        const res = await t.http().post(`/v1/stays/${st.stayId}/notice`).set(O).send({ noticeDate: day }).expect(200);
        check(res.body.expectedCheckoutDate === addDays(day, 30), 'notice expected checkout = +30 days');
        note(`${st.name} gave notice; expected check-out ${res.body.expectedCheckoutDate}.`);
      },
      35: async () => {
        // Same cash entered twice by mistake (two keys); Owner reverses one.
        const st = tenants[10]!;
        await pay(M, st.stayId!, rupees(1000), 'CASH');
        const dup = await pay(M, st.stayId!, rupees(1000), 'CASH');
        await t.http().post(`/v1/payments/${dup.payment.id}/reverse`).set(O).send({ reason: 'Entered twice' }).expect(200);
        modelPayments.push({ amountPaise: -rupees(1000), purpose: 'DUES', method: 'CASH', on: day });
        const receipt = await t.http().get(`/v1/payments?from=${day}&to=${day}`).set(O).expect(200);
        check(receipt.body.some((p: { id: string; reversed: boolean }) => p.id === dup.payment.id && p.reversed), 'duplicate shows as reversed');
        note(`Manager entered ${st.name}'s ₹1,000 cash twice; the Owner reversed the duplicate.`);
      },
      40: async () => {
        const st = tenants[12]!;
        await t.http().post(`/v1/stays/${st.stayId}/charges`).set(O).send({ kind: 'DISCOUNT', amountPaise: rupees(500), dueDate: day, note: 'Festival discount' }).expect(201);
        note(`Owner gave ${st.name} a ₹500 festival discount.`);
      },
      45: async () => {
        // Leaves early on notice: short notice + damage, settled against the deposit (§6.4, §6.5).
        const st = tenants[8]!;
        const prev = await t.http().get(`/v1/stays/${st.stayId}/settlement-preview?checkoutDate=${day}`).set(M).expect(200);
        check(prev.body.shortNoticeDays === 15, `short notice 15 days (got ${prev.body.shortNoticeDays})`);
        check((await t.http().post(`/v1/stays/${st.stayId}/checkout`).set(M).set('Idempotency-Key', randomUUID()).send({ checkoutDate: day })).status === 403, 'manager cannot confirm check-out');
        const deductions = [...prev.body.deductions, { kind: 'DAMAGE', note: 'Broken chair', amountPaise: rupees(500) }];
        const res = await t.http().post(`/v1/stays/${st.stayId}/checkout`).set(O).set('Idempotency-Key', randomUUID()).send({ checkoutDate: day, deductions, refundMethod: 'UPI' }).expect(201);
        const expectedRefund = prev.body.depositHeldPaise - prev.body.pendingDuesPaise - deductions.reduce((s: number, d: { amountPaise: number }) => s + d.amountPaise, 0) + prev.body.creditPaise;
        check(res.body.netRefundPaise === expectedRefund, `refund = deposit − dues − deductions (${res.body.netRefundPaise} vs ${expectedRefund})`);
        modelDepositHeld -= res.body.depositAdjustPaise + res.body.depositRefundPaise;
        st.active = false;
        note(`${st.name} left 15 days early: short notice ${formatINR(prev.body.deductions[0]?.amountPaise ?? 0)} + damage ₹500; refund ${formatINR(res.body.depositRefundPaise)}, still owes ${formatINR(res.body.remainingDuesPaise)}.`);
      },
      50: async () => {
        const tn = await t.http().post('/v1/tenants').set(O).send({ name: 'Varun Iyer', phone: '9810000098' }).expect(201);
        const free = (await t.http().get(`/v1/properties/${propertyId}/rooms`).set(O)).body.rooms.flatMap((r: { id: string; billingMode: string; beds: { id: string; occupancy: string; bedRentPaise: number }[] }) =>
          r.billingMode === 'BED' ? r.beds.filter((b) => b.occupancy === 'VACANT').map((b) => ({ roomId: r.id, bedId: b.id, rent: b.bedRentPaise })) : [],
        );
        const ci = await t.http().post('/v1/stays').set(O).set('Idempotency-Key', randomUUID()).send({ tenantId: tn.body.id, roomId: free[0].roomId, bedId: free[0].bedId, checkInDate: day, rentPaise: free[0].rent }).expect(201);
        const st: SimTenant = { name: 'Varun Iyer', phone: '9810000098', profile: 'onTime', stayId: ci.body.stay.id, tenantId: tn.body.id, beds: 1, active: true };
        tenants.push(st);
        await pay(O, st.stayId!, free[0].rent, 'UPI', 'DEPOSIT');
        note('Varun Iyer checked in to a vacant bed and paid the deposit by UPI.');
      },
    };

    // ── Day-by-day run ──
    for (let i = 0; i <= DAYS; i++) {
      const d = addDays(START, i);
      setDay(d, 6);
      const run = i === 0
        ? (await t.http().get('/v1/jobs/daily').set('Authorization', 'Bearer test-cron-secret-123456').expect(200)).body
        : await jobs.runDaily(d);
      check(run.errors.length === 0, `daily job errors: ${JSON.stringify(run.errors)}`);
      // Tenants entered at activation get their full grace period before any late fee.
      if (i <= 3) check(run.lateFees === 0, `no late fee within the grace period after activation (day ${i}: ${run.lateFees})`);
      setDay(d, 11);
      const dayLog: string[] = [];
      if (run.rentCharges || run.lateFees) dayLog.push(`Daily job: ${n(run.rentCharges, 'rent charge', 'rent charges')}, ${n(run.lateFees, 'late fee', 'late fees')}.`);

      // Monthly staff salary and electricity on the 1st.
      if (d.endsWith('-01')) {
        const e = await t.http().post('/v1/expenses').set(O).set('Idempotency-Key', randomUUID()).send({ propertyId, category: 'STAFF_SALARY', amountPaise: rupees(9000), spentOn: d, method: 'BANK', note: 'Cook + cleaner' }).expect(201);
        modelExpenses.push({ amountPaise: rupees(9000), on: d, approved: true, id: e.body.id });
        for (const st of tenants.filter((x) => x.active)) {
          await t.http().post(`/v1/stays/${st.stayId}/charges`).set(M).send({ kind: 'ELECTRICITY', amountPaise: rupees(300 * st.beds), dueDate: d, note: 'Electricity share' }).expect(201);
        }
        dayLog.push('Paid staff salary ₹9,000; manager added each tenant’s electricity share.');
      }

      if (events[i]) {
        const before = log.length;
        await events[i]!();
        dayLog.push(...log.splice(before).map((s) => s.replace(/^- /, '')));
      }

      // Tenants pay according to their habits.
      const dues = (await t.http().get('/v1/dues').set(O).expect(200)).body as { stayId: string; stayStatus: string; duesPaise: number; oldestDueDate: string }[];
      let paidToday = 0;
      for (const row of dues) {
        const st = tenants.find((x) => x.stayId === row.stayId);
        if (!st || !st.active || row.stayStatus === 'CLOSED') continue;
        const due = row.oldestDueDate;
        const late = (n: number) => d >= addDays(due, n);
        if (st.profile === 'onTime' || st.profile === 'advance') {
          if (late(0)) await pay(O, st.stayId!, row.duesPaise, 'UPI'), paidToday++;
        } else if (st.profile === 'cash') {
          if (late(1)) await pay(M, st.stayId!, row.duesPaise, 'CASH'), paidToday++;
        } else if (st.profile === 'late') {
          if (late(6)) await pay(O, st.stayId!, row.duesPaise, 'UPI'), paidToday++;
        } else if (st.profile === 'partial') {
          if (st.partialFor !== due && late(0)) {
            await pay(O, st.stayId!, Math.floor(row.duesPaise / 200) * 100, 'UPI');
            st.partialFor = due;
            paidToday++;
          } else if (st.partialFor === due && late(10)) {
            await pay(O, st.stayId!, row.duesPaise, 'UPI');
            paidToday++;
          }
        }
      }
      if (paidToday) dayLog.push(`${n(paidToday, 'payment', 'payments')} recorded.`);

      // Remind everyone overdue (FR-10.2), once a week.
      if (i % 7 === 2) {
        const overdue = (await t.http().get('/v1/dues').set(O)).body.filter((r: { daysOverdue: number; stayStatus: string }) => r.daysOverdue > 0 && r.stayStatus !== 'CLOSED');
        for (const r of overdue) {
          const m = await t.http().post('/v1/messages/compose').set(O).send({ kind: 'RENT_REMINDER', stayId: r.stayId }).expect(200);
          check(m.body.url.startsWith('https://wa.me/91'), 'reminder link');
          await t.http().post('/v1/messages/log').set(O).send({ kind: 'RENT_REMINDER', stayId: r.stayId }).expect(201);
        }
        if (overdue.length) dayLog.push(`Remind all: WhatsApp reminders to ${n(overdue.length, 'overdue tenant', 'overdue tenants')}.`);
      }

      await checkInvariants(propertyId, O, tenants);

      // Night summary (FR-8.4) on the 10th day.
      if (i === 10) {
        const sent: PushMessage[] = [];
        setDay(d, 21);
        await night.run(async (m) => void sent.push(...m), d);
        check(sent.length === 1 && sent[0]!.body.startsWith('Collected'), 'night summary pushed to the owner');
        dayLog.push(`Night summary sent: “${sent[0]!.body}”`);
      }

      // Month end: the report must match the model.
      if (addDays(d, 1).endsWith('-01')) {
        const month = d.slice(0, 7);
        const report = (await t.http().get(`/v1/reports/monthly?month=${month}`).set(O).expect(200)).body;
        const { start, end } = monthRange(month);
        const inMonth = (x: { on: string }) => x.on >= start && x.on <= end;
        const collected = modelPayments.filter((p) => p.purpose === 'DUES' && inMonth(p)).reduce((s, p) => s + p.amountPaise, 0);
        const expenses = modelExpenses.filter((e) => e.approved && inMonth(e)).reduce((s, e) => s + e.amountPaise, 0);
        check(report.collectedPaise === collected, `report collected ${report.collectedPaise} vs model ${collected}`);
        check(report.expensesPaise === expenses, `report expenses ${report.expensesPaise} vs model ${expenses}`);
        check(report.profitPaise === collected - expenses, 'profit = collected − expenses');
        check(report.depositsHeldPaise === modelDepositHeld, `deposits held ${report.depositsHeldPaise} vs model ${modelDepositHeld}`);
        const link = await t.http().get(`/v1/reports/monthly/pdf-link?month=${month}`).set(O).expect(200);
        const pdf = await t.http().get(new URL(link.body.url).pathname).expect(200);
        check(pdf.headers['content-type'] === 'application/pdf', 'report PDF');
        dayLog.push(
          `**Month end ${month}:** billed ${formatINR(report.billedPaise)}, collected ${formatINR(report.collectedPaise)}, outstanding ${formatINR(report.outstandingPaise)}, expenses ${formatINR(report.expensesPaise)}, profit ${formatINR(report.profitPaise)}, deposits held ${formatINR(report.depositsHeldPaise)}, occupancy ${report.occupancy.occupancyPct}%. Matches the model; PDF generated.`,
        );
      }

      if (dayLog.length) log.push('', `## ${d}`, ...dayLog.map((s) => `- ${s}`));
    }

    const audit = await t.prisma.asSystem((tx) => tx.auditLog.groupBy({ by: ['action'], _count: true }));
    log.push('', '## Result', '', `${checks} checks passed over ${DAYS + 1} days.`, '', 'Audit log entries by action:', ...audit.sort((a, b) => a.action.localeCompare(b.action)).map((a) => `- ${a.action}: ${a._count}`));
    void vacant;
  });

  /** Every rule the system promises, checked against the database and the model. */
  async function checkInvariants(propertyId: string, O: H, tenants: SimTenant[]) {
    const stays = await t.prisma.asSystem((tx) => tx.stay.findMany({ include: { allocations: true } }));
    const dues = (await t.http().get('/v1/dues').set(O).expect(200)).body as { stayId: string; stayStatus: string; duesPaise: number }[];
    const dash = (await t.http().get('/v1/dashboard/today').set(O).expect(200)).body;
    let pendingActive = 0;

    for (const s of stays) {
      const [charges, payments, allocs] = await t.prisma.asSystem((tx) =>
        Promise.all([tx.charge.findMany({ where: { stayId: s.id } }), tx.payment.findMany({ where: { stayId: s.id } }), tx.paymentAllocation.findMany({ where: { payment: { stayId: s.id } } })]),
      );
      const balance = charges.reduce((a, c) => a + Number(c.amountPaise), 0) - payments.filter((p) => p.purpose === 'DUES').reduce((a, p) => a + Number(p.amountPaise), 0);
      const ledger = (await t.http().get(`/v1/stays/${s.id}/ledger`).set(O).expect(200)).body;
      check(ledger.balancePaise === balance, `stay ${s.id}: ledger balance ${ledger.balancePaise} vs Σ ${balance}`);
      const row = dues.find((r) => r.stayId === s.id);
      check((row?.duesPaise ?? 0) === ledger.duesPaise, `stay ${s.id}: dues list ${row?.duesPaise} vs ledger ${ledger.duesPaise}`);
      if (s.status !== 'CLOSED') pendingActive += ledger.duesPaise;

      // Allocation cache = FIFO replay.
      const key = (a: { paymentId: string; chargeId: string; amountPaise: number | bigint }) => `${a.paymentId}:${a.chargeId}:${Number(a.amountPaise)}`;
      check(JSON.stringify(allocs.map(key).sort()) === JSON.stringify(ledger.allocations.map(key).sort()), `stay ${s.id}: allocations match replay`);

      // Rent once per period, contiguous, generated up to 3 days ahead.
      if (s.status !== 'CLOSED') {
        const rent = charges.filter((c) => c.kind === 'RENT' && !c.reversesChargeId).sort((a, b) => a.periodStart!.getTime() - b.periodStart!.getTime());
        for (let k = 1; k < rent.length; k++) {
          const prevEnd = rent[k - 1]!.periodEnd!.toISOString().slice(0, 10);
          check(rent[k]!.periodStart!.toISOString().slice(0, 10) === addDays(prevEnd, 1), `stay ${s.id}: rent periods contiguous`);
        }
        const lastEnd = rent[rent.length - 1]!.periodEnd!.toISOString().slice(0, 10);
        const billUntil = s.expectedCheckoutDate?.toISOString().slice(0, 10);
        check(addDays(lastEnd, 1) > addDays(day, 3) || (billUntil !== undefined && addDays(lastEnd, 1) > billUntil), `stay ${s.id}: next rent period generated in time (last ends ${lastEnd})`);
      }
    }
    check(dash.money.pendingPaise === pendingActive, `Today pending ${dash.money.pendingPaise} vs Σ ledger ${pendingActive}`);

    // Receipt numbers gap-free per property.
    const receipts = await t.prisma.asSystem((tx) => tx.payment.findMany({ where: { propertyId, receiptNo: { not: null } }, select: { receiptNo: true } }));
    const nums = receipts.map((r) => Number(r.receiptNo!.split('-')[1])).sort((a, b) => a - b);
    check(nums.every((n, i) => n === i + 1), `receipt numbers gap-free (1..${nums.length})`);

    // Collected this month excludes deposits and matches the model; deposits held match.
    const { start, end } = monthRange(day.slice(0, 7));
    const collected = modelPayments.filter((p) => p.purpose === 'DUES' && p.on >= start && p.on <= end).reduce((s, p) => s + p.amountPaise, 0);
    check(dash.money.collectedPaise === collected, `Today collected ${dash.money.collectedPaise} vs model ${collected}`);
    check(dash.money.depositsHeldPaise === modelDepositHeld, `deposits held ${dash.money.depositsHeldPaise} vs model ${modelDepositHeld}`);
    const expenses = modelExpenses.filter((e) => e.approved && e.on >= start && e.on <= end).reduce((s, e) => s + e.amountPaise, 0);
    check(dash.money.expensesPaise === expenses, `Today expenses ${dash.money.expensesPaise} vs model ${expenses}`);

    // Occupancy follows the active stays.
    const grid = (await t.http().get(`/v1/properties/${propertyId}/rooms`).set(O).expect(200)).body;
    const filled = grid.occupancy.occupiedBeds + grid.occupancy.noticeBeds;
    const expectedBeds = tenants.filter((x) => x.active).reduce((s, x) => s + x.beds, 0);
    check(filled === expectedBeds, `occupancy ${filled} vs active stays ${expectedBeds}`);
    void daysInclusive;
  }
});
