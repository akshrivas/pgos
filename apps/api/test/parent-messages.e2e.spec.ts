import { rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { bearer, createTestApp, resetDb, signUpOwner, type TestApp } from './helpers';

/** FR-10.1 / FR-10.4 for hostels where parents pay (Kota): receipts and reminders to the parent's WhatsApp. */
describe('FR-10.1 receipts and reminders to the parent', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function checkIn(tenant: Record<string, unknown>) {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '101', sharing: 1, billingMode: 'BED', rentPaise: rupees(7000) }] });
    const h = bearer(owner.token);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const room = grid.body.rooms[0];
    const created = await t.http().post('/v1/tenants').set(h).send(tenant).expect(201);
    const ci = await t
      .http()
      .post('/v1/stays')
      .set(h)
      .set('Idempotency-Key', randomUUID())
      .send({ tenantId: created.body.id, roomId: room.id, bedId: room.beds[0].id, checkInDate: todayIST(), rentPaise: rupees(7000) })
      .expect(201);
    return { h, stayId: ci.body.stay.id as string };
  }

  it('FR-10.1 a payment returns a parent receipt addressed to the parent, sent to the parent number', async () => {
    const { h, stayId } = await checkIn({ name: 'Ravi Kumar', phone: '9000000001', language: 'en', emergencyName: 'Suresh Kumar', emergencyPhone: '9000000009' });
    const pay = await t.http().post('/v1/payments').set(h).set('Idempotency-Key', randomUUID()).send({ stayId, amountPaise: rupees(4000), method: 'UPI' }).expect(201);
    expect(pay.body.whatsapp.url).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);
    expect(pay.body.whatsappGuardian.url).toMatch(/^https:\/\/wa\.me\/919000000009\?text=/);
    expect(pay.body.whatsappGuardian.text).toMatch(/^Hello Suresh Kumar, we received ₹4,000 for Ravi Kumar at /);
    expect(pay.body.whatsappGuardian.text).toContain('Balance: ₹3,000');

    const dues = await t.http().get('/v1/dues').set(h).expect(200);
    expect(dues.body[0]).toMatchObject({ stayId, hasGuardian: true });

    const reminder = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RENT_REMINDER', stayId, to: 'GUARDIAN' }).expect(200);
    expect(reminder.body.url).toMatch(/^https:\/\/wa\.me\/919000000009\?text=/);
    expect(reminder.body.text).toMatch(/^Hello Suresh Kumar, the rent of ₹3,000 for Ravi Kumar at .* Please pay by UPI to asha@okaxis/);

    const receipt = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RECEIPT', stayId, paymentId: pay.body.payment.id, to: 'GUARDIAN' }).expect(200);
    expect(receipt.body.text).toBe(pay.body.whatsappGuardian.text);

    // The tenant's own reminder is unchanged.
    const own = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RENT_REMINDER', stayId }).expect(200);
    expect(own.body.url).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);
    expect(own.body.text).toMatch(/^Hi Ravi, /);
  });

  it('FR-10.1 Hindi parent message without a parent name uses a polite salutation', async () => {
    const { h, stayId } = await checkIn({ name: 'Ravi Kumar', phone: '9000000001', language: 'hi', emergencyPhone: '9000000009' });
    const msg = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RENT_REMINDER', stayId, to: 'GUARDIAN' }).expect(200);
    expect(msg.body.text).toMatch(/^नमस्ते अभिभावक जी, /);
    expect(msg.body.text).toContain('Ravi Kumar');
  });

  it('FR-10.1 no parent number: no parent receipt, and a parent reminder is refused', async () => {
    const { h, stayId } = await checkIn({ name: 'Ravi Kumar', phone: '9000000001', language: 'en' });
    const pay = await t.http().post('/v1/payments').set(h).set('Idempotency-Key', randomUUID()).send({ stayId, amountPaise: rupees(1000), method: 'CASH' }).expect(201);
    expect(pay.body.whatsappGuardian).toBeNull();
    const dues = await t.http().get('/v1/dues').set(h).expect(200);
    expect(dues.body[0].hasGuardian).toBe(false);
    const refused = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RENT_REMINDER', stayId, to: 'GUARDIAN' }).expect(409);
    expect(refused.body.code).toBe('NO_GUARDIAN_PHONE');
  });

  it('FR-10.5 the Owner edits the parent receipt template; {guardian_name} is only allowed in parent templates', async () => {
    const { h, stayId } = await checkIn({ name: 'Ravi Kumar', phone: '9000000001', language: 'en', emergencyName: 'Suresh Kumar', emergencyPhone: '9000000009' });
    const list = await t.http().get('/v1/org/templates').set(h).expect(200);
    expect(list.body.map((x: { kind: string }) => x.kind)).toEqual(expect.arrayContaining(['RECEIPT_GUARDIAN', 'RENT_REMINDER_GUARDIAN']));
    await t.http().patch('/v1/org/templates').set(h).send({ kind: 'RECEIPT_GUARDIAN', language: 'en', text: 'Dear {guardian_name}, {name} paid {amount}.' }).expect(200);
    const pay = await t.http().post('/v1/payments').set(h).set('Idempotency-Key', randomUUID()).send({ stayId, amountPaise: rupees(7000), method: 'CASH' }).expect(201);
    expect(pay.body.whatsappGuardian.text).toBe('Dear Suresh Kumar, Ravi Kumar paid ₹7,000.');
    const bad = await t.http().patch('/v1/org/templates').set(h).send({ kind: 'RECEIPT', language: 'en', text: 'Dear {guardian_name}' }).expect(400);
    expect(bad.body.details).toEqual({ unknown: ['guardian_name'] });
  });
});
