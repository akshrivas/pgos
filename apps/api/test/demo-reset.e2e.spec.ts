import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

/** Demo environment only: the platform admin can empty every table to rebuild the demo from scratch. */
describe('Demo data reset', () => {
  const ADMIN = '9000099999';
  const body = { confirm: 'DELETE ALL DEMO DATA' };
  let t: TestApp;
  afterEach(async () => {
    delete process.env.DEMO_MODE;
    await t?.app.close();
  });

  it('is refused when DEMO_MODE is off, even for an admin', async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    const admin = await login(t, ADMIN);
    await t.http().post('/v1/admin/demo-reset').set(bearer(admin.accessToken)).send(body).expect(403);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('in DEMO_MODE: admin only, needs the confirm text, then empties every table', async () => {
    process.env.DEMO_MODE = 'true';
    t = await createTestApp();
    await resetDb(t.prisma);
    const owner = await signUpOwner(t, '9000000001');
    await t.http().post('/v1/admin/demo-reset').set(bearer(owner.token)).send(body).expect(403);
    const admin = await login(t, ADMIN);
    const ah = bearer(admin.accessToken);
    await t.http().post('/v1/admin/demo-reset').set(ah).send({ confirm: 'yes' }).expect(400);
    expect(await t.prisma.asSystem((tx) => tx.organization.count())).toBe(1);

    const res = await t.http().post('/v1/admin/demo-reset').set(ah).send(body).expect(201);
    expect(res.body.tablesEmptied).toBeGreaterThan(40);
    expect(await t.prisma.asSystem((tx) => tx.organization.count())).toBe(0);
    expect(await t.prisma.user.count()).toBe(0);
    const rows = await t.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM _prisma_migrations`;
    expect(Number(rows[0]?.n)).toBeGreaterThan(0);
  });
});
