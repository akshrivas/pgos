import { rupees, todayIST } from '@pgos/shared';
import { randomUUID } from 'node:crypto';
import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

describe('FR-10.5 message templates and FSD §6 settings', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function setup() {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '101', sharing: 1, billingMode: 'BED', rentPaise: rupees(7000) }] });
    const h = bearer(owner.token);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const room = grid.body.rooms[0];
    const tenant = await t.http().post('/v1/tenants').set(h).send({ name: 'Ravi Kumar', phone: '9000000001', language: 'en' }).expect(201);
    const ci = await t
      .http()
      .post('/v1/stays')
      .set(h)
      .set('Idempotency-Key', randomUUID())
      .send({ tenantId: tenant.body.id, roomId: room.id, bedId: room.beds[0].id, checkInDate: todayIST(), rentPaise: rupees(7000) })
      .expect(201);
    return { owner, h, stayId: ci.body.stay.id as string };
  }

  it('FR-10.5 the Owner edits a template; reminders and receipts use it; reset restores the default', async () => {
    const { h, stayId } = await setup();
    const list = await t.http().get('/v1/org/templates').set(h).expect(200);
    const reminder = list.body.find((x: { kind: string }) => x.kind === 'RENT_REMINDER');
    expect(reminder.placeholders).toContain('upi_id');
    expect(reminder.languages.find((l: { language: string }) => l.language === 'en')).toMatchObject({ isDefault: true });

    await t.http().patch('/v1/org/templates').set(h).send({ kind: 'RENT_REMINDER', language: 'en', text: 'Dear {name}, {amount} is due. UPI: {upi_id}' }).expect(200);
    const msg = await t.http().post('/v1/messages/compose').set(h).send({ kind: 'RENT_REMINDER', stayId }).expect(200);
    expect(msg.body.text).toBe('Dear Ravi, ₹7,000 is due. UPI: asha@okaxis');

    await t.http().patch('/v1/org/templates').set(h).send({ kind: 'RECEIPT', language: 'en', text: 'Thanks {name}! Receipt: {receipt_link}' }).expect(200);
    const pay = await t.http().post('/v1/payments').set(h).set('Idempotency-Key', randomUUID()).send({ stayId, amountPaise: rupees(1000), method: 'CASH' }).expect(201);
    expect(pay.body.whatsapp.text).toMatch(/^Thanks Ravi! Receipt: http/);

    const bad = await t.http().patch('/v1/org/templates').set(h).send({ kind: 'RENT_REMINDER', language: 'en', text: 'Hi {name} {receipt_no}' }).expect(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FAILED', details: { unknown: ['receipt_no'] } });

    const reset = await t.http().patch('/v1/org/templates').set(h).send({ kind: 'RENT_REMINDER', language: 'en', text: null }).expect(200);
    expect(reset.body.find((x: { kind: string }) => x.kind === 'RENT_REMINDER').languages.find((l: { language: string }) => l.language === 'en').isDefault).toBe(true);
  });

  it('only the Owner edits templates', async () => {
    const { owner, h } = await setup();
    await t.http().post('/v1/org/invites').set(h).send({ phone: '9123456789', propertyIds: [owner.propertyId] }).expect(201);
    const m = bearer((await login(t, '9123456789')).accessToken);
    await t.http().get('/v1/org/templates').set(m).expect(200);
    const denied = await t.http().patch('/v1/org/templates').set(m).send({ kind: 'RECEIPT', language: 'en', text: 'Hello {name} there' }).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('§6 rent settings apply to the next check-in', async () => {
    const { owner, h } = await setup();
    await t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ deposit: { type: 'FIXED', amountPaise: rupees(5000) }, noticeDays: 15, dueDays: 5 }).expect(200);
    await t.http().post(`/v1/properties/${owner.propertyId}/rooms/bulk`).set(h).send({ from: '102', to: '102', sharing: 1, billingMode: 'BED', rentPaise: rupees(6000) }).expect(201);
    const grid = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set(h).expect(200);
    const room = grid.body.rooms[1];
    const tenant = await t.http().post('/v1/tenants').set(h).send({ name: 'Sunil Rao', phone: '9000000002' }).expect(201);
    const ci = await t
      .http()
      .post('/v1/stays')
      .set(h)
      .set('Idempotency-Key', randomUUID())
      .send({ tenantId: tenant.body.id, roomId: room.id, bedId: room.beds[0].id, checkInDate: todayIST(), rentPaise: rupees(6000) })
      .expect(201);
    expect(ci.body.stay.depositAgreedPaise).toBe(rupees(5000));
    expect(ci.body.firstCharge.dueDate > todayIST()).toBe(true);
  });
});
