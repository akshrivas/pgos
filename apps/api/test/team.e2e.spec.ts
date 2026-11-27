import { bearer, createTestApp, login, resetDb, signUpOwner, type TestApp } from './helpers';

describe('FR-1.4 / FR-1.5 / §2 managers, invites and roles', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function ownerWithManager() {
    const owner = await signUpOwner(t, '9876543210');
    const second = await t.http().post('/v1/properties').set(bearer(owner.token)).send({ name: 'Second PG', genderType: 'GIRLS' }).expect(201);
    const invite = await t
      .http()
      .post('/v1/org/invites')
      .set(bearer(owner.token))
      .send({ phone: '9123456789', propertyIds: [owner.propertyId], expenseLimitPaise: 200000 })
      .expect(201);
    const manager = await login(t, '9123456789');
    return { owner, secondPropertyId: second.body.id as string, invite: invite.body, manager };
  }

  it('FR-1.4 owner invites a manager by phone; the manager joins on OTP login', async () => {
    const { owner, invite, manager } = await ownerWithManager();
    expect(invite).toMatchObject({ phone: '+919123456789', role: 'MANAGER', status: 'PENDING', expenseLimitPaise: 200000 });
    expect(invite.whatsappUrl).toMatch(/^https:\/\/wa\.me\/919123456789\?text=/);
    expect(manager.currentOrgId).toBe(owner.orgId);
    expect(manager.memberships).toEqual([expect.objectContaining({ role: 'MANAGER', propertyIds: [owner.propertyId] })]);

    const invites = await t.http().get('/v1/org/invites').set(bearer(owner.token)).expect(200);
    expect(invites.body[0].status).toBe('ACCEPTED');
    const members = await t.http().get('/v1/org/members').set(bearer(owner.token)).expect(200);
    expect(members.body.map((m: { role: string }) => m.role)).toEqual(['OWNER', 'MANAGER']);
  });

  it('acceptance: a Manager sees only assigned properties', async () => {
    const { owner, secondPropertyId, manager } = await ownerWithManager();
    const list = await t.http().get('/v1/properties').set(bearer(manager.accessToken)).expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toEqual([owner.propertyId]);
    const res = await t.http().get(`/v1/properties/${secondPropertyId}`).set(bearer(manager.accessToken)).expect(403);
    expect(res.body.code).toBe('FORBIDDEN_PROPERTY');
    await t.http().get(`/v1/properties/${secondPropertyId}/rooms`).set(bearer(manager.accessToken)).expect(403);
  });

  it('§2 a Manager cannot edit inventory, settings or the team', async () => {
    const { owner, manager } = await ownerWithManager();
    const h = bearer(manager.accessToken);
    const checks = [
      t.http().post('/v1/properties').set(h).send({ name: 'Mine PG', genderType: 'BOYS' }),
      t.http().post(`/v1/properties/${owner.propertyId}/rooms/bulk`).set(h).send({ from: '1', to: '2', sharing: 1, billingMode: 'BED', rentPaise: 100 }),
      t.http().patch(`/v1/properties/${owner.propertyId}/settings`).set(h).send({ graceDays: 1 }),
      t.http().get('/v1/org/members').set(h),
      t.http().post('/v1/org/invites').set(h).send({ phone: '9000000001' }),
      t.http().patch('/v1/org').set(h).send({ name: 'Hijack' }),
    ];
    for (const res of await Promise.all(checks)) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    }
    // Reading the property and its settings is fine.
    await t.http().get(`/v1/properties/${owner.propertyId}/settings`).set(h).expect(200);
  });

  it('one pending invite per number', async () => {
    const owner = await signUpOwner(t, '9876543210');
    await t.http().post('/v1/org/invites').set(bearer(owner.token)).send({ phone: '9123456789' }).expect(201);
    const res = await t.http().post('/v1/org/invites').set(bearer(owner.token)).send({ phone: '9123456789' }).expect(409);
    expect(res.body.code).toBe('INVITE_EXISTS');
  });

  it('a revoked invite does not grant access', async () => {
    const owner = await signUpOwner(t, '9876543210');
    const inv = await t.http().post('/v1/org/invites').set(bearer(owner.token)).send({ phone: '9123456789' }).expect(201);
    await t.http().delete(`/v1/org/invites/${inv.body.id}`).set(bearer(owner.token)).expect(204);
    const manager = await login(t, '9123456789');
    expect(manager.memberships).toEqual([]);
    expect(manager.needsOnboarding).toBe(true);
  });

  it('owner changes a manager\'s properties; access follows on the next request', async () => {
    const { owner, secondPropertyId, manager } = await ownerWithManager();
    const members = await t.http().get('/v1/org/members').set(bearer(owner.token)).expect(200);
    const managerMember = members.body.find((m: { role: string }) => m.role === 'MANAGER');
    await t.http().patch(`/v1/org/members/${managerMember.id}`).set(bearer(owner.token)).send({ propertyIds: [secondPropertyId] }).expect(200);
    await t.http().get(`/v1/properties/${secondPropertyId}`).set(bearer(manager.accessToken)).expect(200);
    await t.http().get(`/v1/properties/${owner.propertyId}`).set(bearer(manager.accessToken)).expect(403);
  });

  it('removing a manager cuts access immediately', async () => {
    const { owner, manager } = await ownerWithManager();
    const members = await t.http().get('/v1/org/members').set(bearer(owner.token)).expect(200);
    const managerMember = members.body.find((m: { role: string }) => m.role === 'MANAGER');
    const ownerMember = members.body.find((m: { role: string }) => m.role === 'OWNER');
    await t.http().delete(`/v1/org/members/${ownerMember.id}`).set(bearer(owner.token)).expect(409);
    await t.http().delete(`/v1/org/members/${managerMember.id}`).set(bearer(owner.token)).expect(204);
    const res = await t.http().get('/v1/properties').set(bearer(manager.accessToken)).expect(403);
    expect(res.body.code).toBe('NO_MEMBERSHIP');
  });

  it('FR-1.5 owner signs out a manager\'s devices', async () => {
    const { owner, manager } = await ownerWithManager();
    const members = await t.http().get('/v1/org/members').set(bearer(owner.token)).expect(200);
    const managerMember = members.body.find((m: { role: string }) => m.role === 'MANAGER');
    const res = await t.http().post(`/v1/org/members/${managerMember.id}/sign-out`).set(bearer(owner.token)).expect(200);
    expect(res.body.revokedSessions).toBe(1);
    await t.http().get('/v1/properties').set(bearer(manager.accessToken)).expect(401);
    await t.http().post('/v1/auth/refresh').send({ refreshToken: manager.refreshToken }).expect(401);
  });

  it('FR-11.1 team changes are in the audit log', async () => {
    const { owner } = await ownerWithManager();
    const actions = await t.prisma.asSystem((tx) => tx.auditLog.findMany({ where: { orgId: owner.orgId }, orderBy: { createdAt: 'asc' } }));
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['invite.create', 'invite.accept']));
  });
});
