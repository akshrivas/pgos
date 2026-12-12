import { Prisma } from '@prisma/client';
import { createTestApp, resetDb, signUpOwner, type TestApp } from './helpers';

/** The DB itself enforces isolation and the ledger rules (FSD §3, §6.6, FR-4.5, FR-11.3). */
describe('database guards', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => resetDb(t.prisma));
  afterAll(() => t.app.close());

  async function seedStay() {
    const owner = await signUpOwner(t, '9876543210', { rooms: [{ from: '101', to: '101', sharing: 2, billingMode: 'BED', rentPaise: 700000 }] });
    return t.prisma.withOrg(owner.orgId, async (tx) => {
      const bed = await tx.bed.findFirstOrThrow({ where: { label: 'A' }, include: { room: true } });
      const tenant = await tx.tenant.create({ data: { orgId: owner.orgId, name: 'Ravi', phone: '+919000000001' } });
      const stay = await tx.stay.create({
        data: {
          orgId: owner.orgId,
          tenantId: tenant.id,
          propertyId: owner.propertyId,
          checkInDate: new Date('2026-03-12'),
          billingAnchorDay: 12,
          depositAgreedPaise: 700000n,
          createdBy: owner.session.user.id,
        },
      });
      await tx.stayAllocation.create({
        data: { orgId: owner.orgId, stayId: stay.id, roomId: bed.roomId, bedId: bed.id, rentPaise: 700000n, startDate: new Date('2026-03-12') },
      });
      const charge = await tx.charge.create({
        data: {
          orgId: owner.orgId,
          propertyId: owner.propertyId,
          stayId: stay.id,
          kind: 'RENT',
          periodStart: new Date('2026-03-12'),
          periodEnd: new Date('2026-04-11'),
          dueDate: new Date('2026-03-12'),
          amountPaise: 700000n,
        },
      });
      return { owner, bed, stay, charge, tenant };
    });
  }

  it('RLS: no org context sees no rows; another org sees nothing', async () => {
    const a = await signUpOwner(t, '9876543210');
    const b = await signUpOwner(t, '9123456789');
    expect(await t.prisma.property.count()).toBe(0);
    expect(await t.prisma.withOrg(a.orgId, (tx) => tx.property.count())).toBe(1);
    expect(await t.prisma.withOrg(b.orgId, (tx) => tx.property.findUnique({ where: { id: a.propertyId } }))).toBeNull();
    expect(await t.prisma.asSystem((tx) => tx.property.count())).toBe(2);
  });

  it('RLS holds even for a connecting user that may bypass it: org and partner work runs as pgos_app', async () => {
    // Neon's owner role has BYPASSRLS; withOrg/withPartner switch to a role that has not.
    const who = (tx: Parameters<Parameters<typeof t.prisma.withOrg>[1]>[0]) =>
      tx.$queryRaw<{ role: string; bypass: boolean }[]>`SELECT current_user AS role, rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user`;
    const id = '00000000-0000-4000-8000-000000000001';
    expect(await t.prisma.withOrg(id, who)).toEqual([{ role: 'pgos_app', bypass: false }]);
    expect(await t.prisma.withPartner(id, who)).toEqual([{ role: 'pgos_app', bypass: false }]);
  });

  it('RLS: cannot write a row into another organisation', async () => {
    const a = await signUpOwner(t, '9876543210');
    const b = await signUpOwner(t, '9123456789');
    await expect(
      t.prisma.withOrg(b.orgId, (tx) => tx.room.create({ data: { orgId: a.orgId, propertyId: a.propertyId, number: 'X', sharing: 1, billingMode: 'BED' } })),
    ).rejects.toThrow(/row-level security/);
  });

  it('FR-11.3 audit rows can never be edited or deleted', async () => {
    const a = await signUpOwner(t, '9876543210');
    await expect(t.prisma.asSystem((tx) => tx.auditLog.updateMany({ where: { orgId: a.orgId }, data: { action: 'tampered' } }))).rejects.toThrow(/append-only/);
    await expect(t.prisma.asSystem((tx) => tx.auditLog.deleteMany({ where: { orgId: a.orgId } }))).rejects.toThrow(/append-only/);
  });

  it('§6.6 charges are never edited; FR-4.5 one RENT charge per stay per period', async () => {
    const { owner, stay, charge } = await seedStay();
    await expect(t.prisma.withOrg(owner.orgId, (tx) => tx.charge.update({ where: { id: charge.id }, data: { amountPaise: 1n } }))).rejects.toThrow(/append-only/);
    await expect(
      t.prisma.withOrg(owner.orgId, (tx) =>
        tx.charge.create({
          data: { orgId: owner.orgId, propertyId: owner.propertyId, stayId: stay.id, kind: 'RENT', periodStart: new Date('2026-03-12'), dueDate: new Date('2026-03-12'), amountPaise: 700000n },
        }),
      ),
    ).rejects.toMatchObject({ code: 'P2002' });
    // A reversal row of the same period is allowed.
    await t.prisma.withOrg(owner.orgId, (tx) =>
      tx.charge.create({
        data: { orgId: owner.orgId, propertyId: owner.propertyId, stayId: stay.id, kind: 'RENT', periodStart: new Date('2026-03-12'), dueDate: new Date('2026-03-12'), amountPaise: -700000n, reversesChargeId: charge.id },
      }),
    );
  });

  it('amount signs are enforced: DISCOUNT negative, RENT positive', async () => {
    const { owner, stay } = await seedStay();
    const base = { orgId: owner.orgId, propertyId: owner.propertyId, stayId: stay.id, dueDate: new Date('2026-03-12') };
    await expect(t.prisma.withOrg(owner.orgId, (tx) => tx.charge.create({ data: { ...base, kind: 'EXTRA', amountPaise: -100n } }))).rejects.toThrow(/charges_amount_sign/);
    await expect(t.prisma.withOrg(owner.orgId, (tx) => tx.charge.create({ data: { ...base, kind: 'DISCOUNT', amountPaise: 100n } }))).rejects.toThrow(/charges_amount_sign/);
    await t.prisma.withOrg(owner.orgId, (tx) => tx.charge.create({ data: { ...base, kind: 'DISCOUNT', amountPaise: -100n } }));
  });

  it('a bed cannot have two open allocations', async () => {
    const { owner, bed } = await seedStay();
    const err = await t.prisma
      .withOrg(owner.orgId, async (tx) => {
        const tenant = await tx.tenant.create({ data: { orgId: owner.orgId, name: 'Second', phone: '+919000000002' } });
        const stay = await tx.stay.create({
          data: { orgId: owner.orgId, tenantId: tenant.id, propertyId: owner.propertyId, checkInDate: new Date('2026-03-15'), billingAnchorDay: 15, createdBy: owner.session.user.id },
        });
        return tx.stayAllocation.create({
          data: { orgId: owner.orgId, stayId: stay.id, roomId: bed.roomId, bedId: bed.id, rentPaise: 700000n, startDate: new Date('2026-03-15') },
        });
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((err as Prisma.PrismaClientKnownRequestError).code).toBe('P2002');
  });

  it('the room grid shows an occupied bed from an open allocation', async () => {
    const { owner } = await seedStay();
    const res = await t.http().get(`/v1/properties/${owner.propertyId}/rooms`).set({ Authorization: `Bearer ${owner.token}` }).expect(200);
    expect(res.body.rooms[0].beds.map((b: { occupancy: string }) => b.occupancy)).toEqual(['OCCUPIED', 'VACANT']);
    expect(res.body.rooms[0].beds[0].stay).toMatchObject({ tenantName: 'Ravi' });
    expect(res.body.occupancy.occupancyPct).toBe(50);
  });
});
