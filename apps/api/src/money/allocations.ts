import { now, today as clockToday } from '../common/clock';
import type { LocalDate } from '@pgos/shared';
import { todayIST } from '@pgos/shared';
import { fromPaise } from '../common/convert';
import type { Tx } from '../prisma/prisma.service';
import { loadLedger } from '../tenants/ledger';

/**
 * payment_allocations is a derived cache of the FIFO replay (FSD §6.2): it is
 * rewritten whenever a stay's charges or payments change, inside the same
 * transaction, so it never drifts from the ledger.
 */
export async function syncAllocations(tx: Tx, orgId: string, stayId: string, today: LocalDate = clockToday()) {
  const ledger = await loadLedger(tx, stayId, today);
  const paymentIds = ledger.payments.map((p) => p.id);
  if (paymentIds.length) await tx.paymentAllocation.deleteMany({ where: { paymentId: { in: paymentIds } } });
  const rows = ledger.state.allocations.filter((a) => a.amountPaise > 0);
  if (rows.length) {
    await tx.paymentAllocation.createMany({
      data: rows.map((a) => ({ orgId, paymentId: a.paymentId, chargeId: a.chargeId, amountPaise: fromPaise(a.amountPaise) })),
    });
  }
  return ledger;
}

/** Gap-free receipt numbers per property (FSD §4): the row lock serialises concurrent payments. */
export async function nextReceiptNo(tx: Tx, propertyId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ n: number }[]>`
    UPDATE receipt_counters SET next_no = next_no + 1 WHERE property_id = ${propertyId}::uuid RETURNING next_no - 1 AS n`;
  if (!rows[0]) throw new Error(`No receipt counter for property ${propertyId}`);
  return Number(rows[0].n);
}
