import { now, today as clockToday } from '../common/clock';
import { replayLedger, todayIST, type LedgerState } from '@pgos/shared';
import type { Charge, Payment } from '@prisma/client';
import { toLocalDate, toPaise } from '../common/convert';
import type { Tx } from '../prisma/prisma.service';

/** Replay one stay's charges and payments (FSD §6.2). Rows must be in ledger order (see the queries below). */
function replay(charges: Charge[], payments: Payment[], today: string): LedgerState {
  return replayLedger(
    charges.map((c) => ({
      id: c.id,
      kind: c.kind,
      dueDate: toLocalDate(c.dueDate),
      amountPaise: toPaise(c.amountPaise),
      reversesChargeId: c.reversesChargeId,
      createdAt: c.createdAt,
    })),
    payments.map((p) => ({
      id: p.id,
      amountPaise: toPaise(p.amountPaise),
      purpose: p.purpose,
      reversesPaymentId: p.reversesPaymentId,
      receivedAt: p.receivedAt,
    })),
    today,
  );
}

const CHARGE_ORDER = [{ dueDate: 'asc' as const }, { createdAt: 'asc' as const }];
const PAYMENT_ORDER = { receivedAt: 'asc' as const };

/** Load a stay's charges and payments and replay them (FSD §6.2). */
export async function loadLedger(tx: Tx, stayId: string, today = clockToday()): Promise<{ state: LedgerState; charges: Charge[]; payments: Payment[] }> {
  const charges = await tx.charge.findMany({ where: { stayId }, orderBy: CHARGE_ORDER });
  const payments = await tx.payment.findMany({ where: { stayId }, orderBy: PAYMENT_ORDER });
  return { state: replay(charges, payments, today), charges, payments };
}

/**
 * The same replay for many stays with two queries in all (lists, dashboard, reports), instead of
 * two per stay: every query is a round trip to the database.
 */
export async function loadLedgers(tx: Tx, stayIds: readonly string[], today = clockToday()): Promise<Map<string, { state: LedgerState; charges: Charge[]; payments: Payment[] }>> {
  const out = new Map<string, { state: LedgerState; charges: Charge[]; payments: Payment[] }>();
  if (stayIds.length === 0) return out;
  const ids = [...new Set(stayIds)];
  const charges = await tx.charge.findMany({ where: { stayId: { in: ids } }, orderBy: CHARGE_ORDER });
  const payments = await tx.payment.findMany({ where: { stayId: { in: ids } }, orderBy: PAYMENT_ORDER });
  const chargesBy = new Map<string, Charge[]>(ids.map((id) => [id, []]));
  const paymentsBy = new Map<string, Payment[]>(ids.map((id) => [id, []]));
  for (const c of charges) chargesBy.get(c.stayId)!.push(c);
  for (const p of payments) paymentsBy.get(p.stayId)!.push(p);
  for (const id of ids) {
    const c = chargesBy.get(id)!;
    const p = paymentsBy.get(id)!;
    out.set(id, { state: replay(c, p, today), charges: c, payments: p });
  }
  return out;
}

/** Balances for many stays at once (tenant list): Σ charges − Σ DUES payments. */
export async function balancesByStay(tx: Tx, stayIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (stayIds.length === 0) return out;
  const [charges, payments] = await Promise.all([
    tx.charge.groupBy({ by: ['stayId'], where: { stayId: { in: stayIds } }, _sum: { amountPaise: true } }),
    tx.payment.groupBy({ by: ['stayId'], where: { stayId: { in: stayIds }, purpose: 'DUES' }, _sum: { amountPaise: true } }),
  ]);
  for (const c of charges) out.set(c.stayId, toPaise(c._sum.amountPaise ?? 0n));
  for (const p of payments) out.set(p.stayId, (out.get(p.stayId) ?? 0) - toPaise(p._sum.amountPaise ?? 0n));
  return out;
}
