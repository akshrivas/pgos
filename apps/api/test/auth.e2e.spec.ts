import { bearer, createTestApp, login, resetDb, type TestApp } from './helpers';

describe('FR-1.1 / FR-1.5 OTP login and sessions', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  it('FR-1.1 signs up a new number with a 6-digit OTP', async () => {
    const res = await t.http().post('/v1/auth/otp/send').send({ phone: '98765 43210' }).expect(200);
    expect(res.body).toEqual({ expiresInSeconds: 300 });
    const code = t.sms.codes.get('+919876543210')!;
    expect(code).toMatch(/^\d{6}$/);

    const verify = await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code }).expect(200);
    expect(verify.body).toMatchObject({ currentOrgId: null, memberships: [], needsOnboarding: true, user: { phone: '+919876543210' } });
    expect(verify.body.accessToken).toBeTruthy();
    expect(verify.body.refreshToken).toBeTruthy();

    // The OTP is stored hashed, never in clear.
    const row = await t.prisma.otpChallenge.findUnique({ where: { phone: '+919876543210' } });
    expect(row?.codeHash).not.toContain(code);
  });

  it('FR-1.1 a code works only once', async () => {
    await t.http().post('/v1/auth/otp/send').send({ phone: '9876543210' }).expect(200);
    const code = t.sms.codes.get('+919876543210')!;
    await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code }).expect(200);
    const again = await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code }).expect(400);
    expect(again.body.code).toBe('OTP_EXPIRED');
  });

  it('FR-1.1 OTP expires after 5 minutes', async () => {
    await t.http().post('/v1/auth/otp/send').send({ phone: '9876543210' }).expect(200);
    const code = t.sms.codes.get('+919876543210')!;
    await t.prisma.otpChallenge.update({ where: { phone: '+919876543210' }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code }).expect(400);
    expect(res.body.code).toBe('OTP_EXPIRED');
  });

  it('FR-1.1 five wrong tries lock the number for 15 minutes', async () => {
    await t.http().post('/v1/auth/otp/send').send({ phone: '9876543210' }).expect(200);
    const code = t.sms.codes.get('+919876543210')!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 1; i <= 4; i++) {
      const res = await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code: wrong }).expect(400);
      expect(res.body).toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: 5 - i } });
    }
    const locked = await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code: wrong }).expect(429);
    expect(locked.body.code).toBe('OTP_LOCKED');
    const retryAt = new Date(locked.body.details.retryAt).getTime();
    expect(retryAt - Date.now()).toBeGreaterThan(14 * 60 * 1000);

    // Even the right code is refused while locked, and no new code can be sent.
    await t.http().post('/v1/auth/otp/verify').send({ phone: '9876543210', code }).expect(429);
    await t.http().post('/v1/auth/otp/send').send({ phone: '9876543210' }).expect(429);
  });

  it('FSD §9 rate-limits OTP sends', async () => {
    await t.http().post('/v1/auth/otp/send').send({ phone: '9876543210' }).expect(200);
    const res = await t.http().post('/v1/auth/otp/send').send({ phone: '9876543210' }).expect(429);
    expect(res.body.code).toBe('OTP_RATE_LIMITED');
  });

  it('rejects invalid phone numbers with the shared error shape', async () => {
    const res = await t.http().post('/v1/auth/otp/send').send({ phone: '12345' }).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ path: 'phone', message: 'PHONE_INVALID' }] });
  });

  it('FR-1.5 refresh rotates the token; the old one stops working', async () => {
    const s = await login(t, '9876543210');
    const r1 = await t.http().post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200);
    expect(r1.body.refreshToken).not.toBe(s.refreshToken);
    const stale = await t.http().post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    expect(stale.body.code).toBe('REFRESH_INVALID');
    await t.http().post('/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(200);
  });

  it('logout ends the session for both tokens', async () => {
    const s = await login(t, '9876543210');
    await t.http().get('/v1/me').set(bearer(s.accessToken)).expect(200);
    await t.http().post('/v1/auth/logout').set(bearer(s.accessToken)).expect(204);
    const me = await t.http().get('/v1/me').set(bearer(s.accessToken)).expect(401);
    expect(me.body.code).toBe('UNAUTHENTICATED');
    await t.http().post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
  });

  it('requires a token on protected routes', async () => {
    const res = await t.http().get('/v1/properties').expect(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('a user without an organisation must onboard first', async () => {
    const s = await login(t, '9876543210');
    const res = await t.http().get('/v1/properties').set(bearer(s.accessToken)).expect(403);
    expect(res.body.code).toBe('ONBOARDING_REQUIRED');
  });
});
