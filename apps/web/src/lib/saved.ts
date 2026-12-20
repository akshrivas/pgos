'use client';

/**
 * Saved PGs and recently viewed PGs live in this browser only (localStorage): a per-visitor
 * convenience, never account data. Each entry is a small snapshot for drawing a card; the
 * PG page itself always shows live beds and rent.
 */
export interface PgSnap {
  slug: string;
  name: string;
  where: string;
  photo: string | null;
  rentPaise: number | null;
  freeBeds: number;
  rating: number | null;
  ratingCount: number;
  verified: boolean;
}

const SAVED = 'kn_saved';
const RECENT = 'kn_recent';
export const SAVED_CHANGED = 'kn-saved-changed';

function read(key: string): PgSnap[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? (v as PgSnap[]).filter((x) => x && typeof x.slug === 'string') : [];
  } catch {
    return [];
  }
}

function write(key: string, list: PgSnap[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* private mode or storage full: the heart just won't stick */
  }
  window.dispatchEvent(new Event(SAVED_CHANGED));
}

export const savedList = () => read(SAVED);
export const recentList = () => read(RECENT);
export const isSaved = (slug: string) => read(SAVED).some((x) => x.slug === slug);

/** Adds or removes; returns the new state. */
export function toggleSaved(snap: PgSnap): boolean {
  const list = read(SAVED);
  const on = list.some((x) => x.slug === snap.slug);
  write(SAVED, on ? list.filter((x) => x.slug !== snap.slug) : [snap, ...list].slice(0, 50));
  return !on;
}

export function removeSaved(slug: string) {
  write(SAVED, read(SAVED).filter((x) => x.slug !== slug));
}

export function rememberView(snap: PgSnap) {
  write(RECENT, [snap, ...read(RECENT).filter((x) => x.slug !== snap.slug)].slice(0, 12));
  // Keep a saved copy fresh too.
  const saved = read(SAVED);
  if (saved.some((x) => x.slug === snap.slug)) write(SAVED, saved.map((x) => (x.slug === snap.slug ? snap : x)));
}
