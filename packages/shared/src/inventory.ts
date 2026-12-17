import type { BedOccupancy, BedStatus, StayStatus } from './enums';

/** Rooms and beds (FSD §5.2) and derived occupancy (§4). */

export const MAX_ROOMS_PER_BULK = 200;

/**
 * Expand a bulk room range (FR-2.2): "101"–"110" → 101…110. Keeps zero
 * padding ("01"–"10") and a shared non-numeric prefix ("G1"–"G4").
 */
export function expandRoomRange(from: string, to: string): string[] {
  const a = /^(.*?)(\d+)$/.exec(from.trim());
  const b = /^(.*?)(\d+)$/.exec(to.trim());
  if (!a || !b) throw new RangeError('Room numbers must end in digits');
  const [, prefixA, numA] = a as unknown as [string, string, string];
  const [, prefixB, numB] = b as unknown as [string, string, string];
  if (prefixA !== prefixB) throw new RangeError('Range start and end must share a prefix');
  const start = Number(numA);
  const end = Number(numB);
  if (end < start) throw new RangeError('Range end must not be before start');
  if (end - start + 1 > MAX_ROOMS_PER_BULK) throw new RangeError(`At most ${MAX_ROOMS_PER_BULK} rooms at once`);
  const width = numA.startsWith('0') ? numA.length : 0;
  const out: string[] = [];
  for (let n = start; n <= end; n++) out.push(`${prefixA}${String(n).padStart(width, '0')}`);
  return out;
}

/** The room number after the highest plain-number room ("101", "112" → "113"); `fallback` when there is none. */
export function nextRoomNumber(existing: readonly string[], fallback = '101'): string {
  let max = 0;
  for (const n of existing) if (/^\d+$/.test(n.trim())) max = Math.max(max, Number(n));
  return max > 0 ? String(max + 1) : fallback;
}

/**
 * Simple room setup: groups of rooms numbered one after another. `groups[i].start` restarts the
 * numbering at that group ("201" for the second floor); otherwise it continues from the group
 * before. [{count: 10}, {count: 2}] from "101" → 101–110, 111–112. Keeps prefixes and zero padding.
 */
export function numberRoomGroups(firstNumber: string, groups: readonly { count: number; start?: string }[]): { from: string; to: string }[] {
  let cursor = firstNumber.trim();
  return groups.map((g) => {
    const start = g.start?.trim() || cursor;
    const m = /^(.*?)(\d+)$/.exec(start);
    if (!m) throw new RangeError('Room numbers must end in digits');
    const [, prefix, digits] = m as unknown as [string, string, string];
    if (!Number.isInteger(g.count) || g.count < 1 || g.count > MAX_ROOMS_PER_BULK) throw new RangeError(`1–${MAX_ROOMS_PER_BULK} rooms per group`);
    const width = digits.startsWith('0') ? digits.length : 0;
    const fmt = (n: number) => `${prefix}${String(n).padStart(width, '0')}`;
    const end = Number(digits) + g.count - 1;
    cursor = fmt(end + 1);
    return { from: fmt(Number(digits)), to: fmt(end) };
  });
}

/** Bed labels A, B, C… for a sharing count (1–6). */
export function bedLabels(sharing: number): string[] {
  if (!Number.isInteger(sharing) || sharing < 1 || sharing > 6) throw new RangeError('Sharing must be 1–6');
  return Array.from({ length: sharing }, (_, i) => String.fromCharCode(65 + i));
}

/** Bed status for the room grid (FR-2.5): BLOCKED, else from the active stay on it. */
export function deriveBedOccupancy(bedStatus: BedStatus, activeStayStatus: StayStatus | null): BedOccupancy {
  if (bedStatus === 'BLOCKED') return 'BLOCKED';
  if (activeStayStatus === 'ACTIVE') return 'OCCUPIED';
  if (activeStayStatus === 'NOTICE') return 'NOTICE';
  return 'VACANT';
}

export interface OccupancySummary {
  totalBeds: number;
  activeBeds: number;
  occupiedBeds: number;
  noticeBeds: number;
  vacantBeds: number;
  blockedBeds: number;
  /** occupied ÷ active beds, 0–100, one decimal. Beds on notice still count as occupied. */
  occupancyPct: number;
}

export function summarizeOccupancy(statuses: readonly BedOccupancy[]): OccupancySummary {
  const count = (s: BedOccupancy) => statuses.filter((x) => x === s).length;
  const occupied = count('OCCUPIED');
  const notice = count('NOTICE');
  const vacant = count('VACANT');
  const blocked = count('BLOCKED');
  const active = statuses.length - blocked;
  const filled = occupied + notice;
  return {
    totalBeds: statuses.length,
    activeBeds: active,
    occupiedBeds: occupied,
    noticeBeds: notice,
    vacantBeds: vacant,
    blockedBeds: blocked,
    occupancyPct: active === 0 ? 0 : Math.round((filled * 1000) / active) / 10,
  };
}

/** Receipt numbers are gap-free per property: SSP-000123 (FSD §4 receipt_counters). */
export function formatReceiptNo(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(6, '0')}`;
}

/** A receipt prefix suggestion from the property name: "Sai Shree PG" → "SSP". */
export function suggestReceiptPrefix(propertyName: string): string {
  const letters = propertyName
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, '').charAt(0))
    .join('')
    .toUpperCase();
  return (letters || 'PG').slice(0, 5);
}
