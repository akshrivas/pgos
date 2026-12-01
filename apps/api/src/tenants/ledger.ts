import { now, today as clockToday } from '../common/clock';
import { replayLedger, todayIST, type LedgerState } from '@pgos/shared';
import type { Charge, Payment } from '@prisma/client';
import { toLocalDate, toPaise } from '../common/convert';
import type { Tx } from '../prisma/prisma.service';

/** Load a stay's charges and payments and replay them (FSD §6.2). */
export async function loadLedger(tx: Tx, stayId: string, today = clockToday()): Promise<{ state: LedgerState; charges: Charge[]; payments: Payment[] }> {
  const [charges, payments] = await Promise.all([
    tx.charge.findMany({ where: { stayId }, orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] }),
    tx.payment.findMany({ where: { stayId }, orderBy: { receivedAt: 'asc' } }),
  ]);
  const state = replayLedger(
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
  return { state, charges, payments };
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
