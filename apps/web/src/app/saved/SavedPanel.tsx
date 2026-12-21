'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CategoryPic } from '../../components/Icons';
import { SnapCard } from '../../components/SnapCard';
import { SAVED_CHANGED, savedList, type PgSnap } from '../../lib/saved';

export function SavedPanel() {
  const [list, setList] = useState<PgSnap[] | null>(null);
  useEffect(() => {
    const read = () => setList(savedList());
    read();
    window.addEventListener(SAVED_CHANGED, read);
    return () => window.removeEventListener(SAVED_CHANGED, read);
  }, []);
  if (list === null) return null;
  if (!list.length)
    return (
      <div className="empty-state">
        <CategoryPic kind="PG" size={72} />
        <h2>No saved PGs yet</h2>
        <p>Tap the heart on any PG to keep it here and compare later.</p>
        <Link className="btn btn-brand" href="/cities">
          Find a place
        </Link>
      </div>
    );
  return (
    <>
      <p className="soft">Saved on this phone. Open a PG to see today&apos;s free beds.</p>
      <div className="cards" style={{ marginTop: 14 }}>
        {list.map((s) => (
          <SnapCard key={s.slug} s={s} />
        ))}
      </div>
    </>
  );
}
