import { CHARGE_KIND_PRIORITY, type ChargeKind, type ChargeStatus } from './enums';
import type { LocalDate } from './dates';
import type { Paise } from './money';

/**
 * Tenant ledger and payment allocation (FSD §4 derived values, §6.2).
 *
 * The ledger is append-only: a mistake is fixed by a reversing row that points
 * at the original (`reversesChargeId` / `reversesPaymentId`) and carries the
 * negative amount (a partial reversal carries part of it). Everything here is
 * derived by replaying the rows, so Today, Reports and the tenant profile
 * always agree (acceptance §10.2).
 */

export interface LedgerCharge {
  id: string;
  kind: ChargeKind;
  dueDate: LocalDate;
  /** Positive for what the tenant owes; negative for DISCOUNT and reversal rows. */
  amountPaise: Paise;
  reversesChargeId?: string | null;
  /** Tie-breaker after due date and kind; creation order. */
  createdAt?: Date | string | null;
}

export interface LedgerPayment {
  id: string;
  /** Positive for money received; negative for reversal rows. */
  amountPaise: Paise;
  /** Only DUES payments settle charges; DEPOSIT payments live in the deposit ledger (FR-6.2). */
  purpose: 'DUES' | 'DEPOSIT';
  reversesPaymentId?: string | null;
  receivedAt?: Date | string | null;
}

export interface ChargeState {
  id: string;
  kind: ChargeKind;
  dueDate: LocalDate;
  /** Original amount less reversals. */
  netPaise: Paise;
  allocatedPaise: Paise;
  outstandingPaise: Paise;
  status: ChargeStatus;
  reversed: boolean;
}

export interface Allocation {
  paymentId: string;
  chargeId: string;
  amountPaise: Paise;
}

export interface LedgerState {
  charges: ChargeState[];
  allocations: Allocation[];
  /** Σ charges − Σ DUES payments. Positive = tenant owes; negative = advance credit. */
  balancePaise: Paise;
  /** Σ outstanding on charges (≥ 0). */
  duesPaise: Paise;
  /** Unapplied advance (≥ 0). FR-5.3. */
  creditPaise: Paise;
  /** Outstanding on charges whose due date has passed. */
  overduePaise: Paise;
  /** Oldest due date with something outstanding (Dues report, FR-9.2). */
  oldestDueDate: LocalDate | null;
}

function ts(value: Date | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

/** Allocation order: due date, then RENT before ELECTRICITY/EXTRA/LATE_FEE, then creation. */
export function compareForAllocation(a: LedgerCharge, b: LedgerCharge): number {
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  const k = CHARGE_KIND_PRIORITY[a.kind] - CHARGE_KIND_PRIORITY[b.kind];
  if (k !== 0) return k;
  const t = ts(a.createdAt) - ts(b.createdAt);
  if (t !== 0) return t;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function chargeStatus(netPaise: Paise, allocatedPaise: Paise, dueDate: LocalDate, today: LocalDate): ChargeStatus {
  if (allocatedPaise >= netPaise) return 'PAID';
  if (allocatedPaise > 0) return 'PARTIAL';
  return dueDate < today ? 'OVERDUE' : 'DUE';
}

/**
 * Replay a stay's ledger. Credits (DUES payments net of reversals, plus
 * DISCOUNT charges) are pooled and settle debit charges oldest-first; any
 * remainder is advance credit that settles new charges as they are created
 * (FSD §6.2 rules 1–3). Per-charge results do not depend on payment order.
 */
export function replayLedger(
  charges: readonly LedgerCharge[],
  payments: readonly LedgerPayment[],
  today: LocalDate,
): LedgerState {
  // Net each original charge with its reversals.
  const reversalsByCharge = new Map<string, Paise>();
  for (const c of charges) {
    if (c.reversesChargeId) {
      reversalsByCharge.set(c.reversesChargeId, (reversalsByCharge.get(c.reversesChargeId) ?? 0) + c.amountPaise);
    }
  }
  const originals = charges.filter((c) => !c.reversesChargeId);

  const reversalsByPayment = new Map<string, Paise>();
  for (const p of payments) {
    if (p.reversesPaymentId) {
      reversalsByPayment.set(p.reversesPaymentId, (reversalsByPayment.get(p.reversesPaymentId) ?? 0) + p.amountPaise);
    }
  }

  // Credit sources, in the order they arrived.
  interface Credit {
    paymentId: string | null; // null for discounts (not a payment)
    remaining: Paise;
    at: number;
  }
  const credits: Credit[] = [];
  for (const p of payments) {
    if (p.purpose !== 'DUES' || p.reversesPaymentId) continue;
    const net = p.amountPaise + (reversalsByPayment.get(p.id) ?? 0);
    if (net > 0) credits.push({ paymentId: p.id, remaining: net, at: ts(p.receivedAt) });
  }
  for (const c of originals) {
    const net = c.amountPaise + (reversalsByCharge.get(c.id) ?? 0);
    if (net < 0) credits.push({ paymentId: null, remaining: -net, at: ts(c.createdAt) });
  }
  credits.sort((a, b) => a.at - b.at);

  const debits = originals
    .map((c) => ({ charge: c, net: c.amountPaise + (reversalsByCharge.get(c.id) ?? 0) }))
    .sort((a, b) => compareForAllocation(a.charge, b.charge));

  const allocations: Allocation[] = [];
  const chargeStates: ChargeState[] = [];
  let creditIndex = 0;

  for (const { charge, net } of debits) {
    let allocated = 0;
    if (net > 0) {
      let need = net;
      while (need > 0 && creditIndex < credits.length) {
        const credit = credits[creditIndex]!;
        const take = Math.min(need, credit.remaining);
        credit.remaining -= take;
        need -= take;
        allocated += take;
        if (credit.paymentId) allocations.push({ paymentId: credit.paymentId, chargeId: charge.id, amountPaise: take });
        if (credit.remaining === 0) creditIndex++;
      }
    }
    const positiveNet = Math.max(net, 0);
    chargeStates.push({
      id: charge.id,
      kind: charge.kind,
      dueDate: charge.dueDate,
      netPaise: net,
      allocatedPaise: allocated,
      outstandingPaise: positiveNet - allocated,
      status: chargeStatus(positiveNet, allocated, charge.dueDate, today),
      reversed: (reversalsByCharge.get(charge.id) ?? 0) !== 0 && net === 0,
    });
  }

  // Merge split allocations for the same payment/charge pair.
  const merged = new Map<string, Allocation>();
  for (const a of allocations) {
    const key = `${a.paymentId}|${a.chargeId}`;
    const existing = merged.get(key);
    if (existing) existing.amountPaise += a.amountPaise;
    else merged.set(key, { ...a });
  }

  let chargeTotal = 0;
  for (const c of charges) chargeTotal += c.amountPaise;
  let paymentTotal = 0;
  for (const p of payments) if (p.purpose === 'DUES') paymentTotal += p.amountPaise;

  let dues = 0;
  let overdue = 0;
  let oldest: LocalDate | null = null;
  for (const c of chargeStates) {
    if (c.outstandingPaise <= 0) continue;
    dues += c.outstandingPaise;
    if (c.dueDate < today) overdue += c.outstandingPaise;
    if (oldest === null || c.dueDate < oldest) oldest = c.dueDate;
  }
  let credit = 0;
  for (const c of credits) credit += c.remaining;

  return {
    charges: chargeStates,
    allocations: [...merged.values()],
    balancePaise: chargeTotal - paymentTotal,
    duesPaise: dues,
    creditPaise: credit,
    overduePaise: overdue,
    oldestDueDate: oldest,
  };
}

/** Tenant balance (FSD §4): Σ charges − Σ DUES payments. Used by the nightly consistency check. */
export function tenantBalance(charges: readonly Pick<LedgerCharge, 'amountPaise'>[], payments: readonly Pick<LedgerPayment, 'amountPaise' | 'purpose'>[]): Paise {
  let total = 0;
  for (const c of charges) total += c.amountPaise;
  for (const p of payments) if (p.purpose === 'DUES') total -= p.amountPaise;
  return total;
}

/** Deposit ledger balance (FSD §4): collected − deducted − refunded. Entries carry positive amounts. */
export function depositBalance(entries: readonly { type: 'COLLECTED' | 'DEDUCTED' | 'REFUNDED'; amountPaise: Paise }[]): Paise {
  let held = 0;
  for (const e of entries) held += e.type === 'COLLECTED' ? e.amountPaise : -e.amountPaise;
  return held;
}
