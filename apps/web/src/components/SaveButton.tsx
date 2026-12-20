'use client';

import { useEffect, useState } from 'react';
import { isSaved, SAVED_CHANGED, toggleSaved, type PgSnap } from '../lib/saved';
import { IHeart, IHeartFill } from './Icons';

/** Heart on a PG card or page. Saved PGs stay in this browser (see lib/saved). */
export function SaveButton({ snap, className = 'save-btn' }: { snap: PgSnap; className?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(isSaved(snap.slug));
    read();
    window.addEventListener(SAVED_CHANGED, read);
    return () => window.removeEventListener(SAVED_CHANGED, read);
  }, [snap.slug]);
  return (
    <button
      type="button"
      className={`${className}${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Remove ${snap.name} from saved` : `Save ${snap.name}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOn(toggleSaved(snap));
      }}
    >
      {on ? <IHeartFill size={20} /> : <IHeart size={20} />}
    </button>
  );
}
