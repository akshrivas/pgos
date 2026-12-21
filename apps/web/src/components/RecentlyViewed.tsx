'use client';

import { useEffect, useState } from 'react';
import { recentList, rememberView, SAVED_CHANGED, type PgSnap } from '../lib/saved';
import { IClock } from './Icons';
import { SnapCard } from './SnapCard';

/** Home: PGs this visitor opened lately. Hidden until there is one. */
export function RecentlyViewed() {
  const [list, setList] = useState<PgSnap[]>([]);
  useEffect(() => {
    const read = () => setList(recentList());
    read();
    window.addEventListener(SAVED_CHANGED, read);
    return () => window.removeEventListener(SAVED_CHANGED, read);
  }, []);
  if (!list.length) return null;
  return (
    <section className="hsec">
      <div className="hsec-head">
        <h2>
          <span className="hsec-ico" style={{ color: 'var(--brand)' }}>
            <IClock />
          </span>
          Recently viewed
        </h2>
      </div>
      <div className="hscroll">
        {list.map((s) => (
          <SnapCard key={s.slug} s={s} />
        ))}
      </div>
    </section>
  );
}

/** Put on a PG page: remembers it for Recently viewed. */
export function TrackView({ snap }: { snap: PgSnap }) {
  useEffect(() => {
    rememberView(snap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.slug]);
  return null;
}
