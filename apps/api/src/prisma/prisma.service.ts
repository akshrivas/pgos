import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type Tx = Prisma.TransactionClient;

/**
 * All org data is read and written inside `withOrg`, which opens a
 * transaction and sets `app.org_id` so PostgreSQL row-level security only
 * shows that organisation's rows (FSD §3). `asSystem` is for the few places
 * that legitimately cross organisations: login lookups, jobs and public
 * receipt pages. Outside both, RLS tables return nothing.
 *
 * `withOrg` / `withPartner` also switch to the `pgos_app` role (no BYPASSRLS) for the
 * transaction, so the policies hold even when the connecting user could bypass them.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  withOrg<T>(orgId: string, fn: (tx: Tx) => Promise<T>, options?: { timeout?: number }): Promise<T> {
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE pgos_app`;
        await tx.$executeRaw`SELECT set_config('app.org_id', ${orgId}, true)`;
        return fn(tx);
      },
      { timeout: options?.timeout ?? 15_000 },
    );
  }

  /** Mess Manager data: RLS shows only rows of this partner (`app.partner_id`). */
  withPartner<T>(partnerId: string, fn: (tx: Tx) => Promise<T>, options?: { timeout?: number }): Promise<T> {
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE pgos_app`;
        await tx.$executeRaw`SELECT set_config('app.partner_id', ${partnerId}, true)`;
        return fn(tx);
      },
      { timeout: options?.timeout ?? 15_000 },
    );
  }

  asSystem<T>(fn: (tx: Tx) => Promise<T>, options?: { timeout?: number }): Promise<T> {
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true)`;
        return fn(tx);
      },
      { timeout: options?.timeout ?? 15_000 },
    );
  }
}
