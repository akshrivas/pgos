'use client';

import Link from 'next/link';
import { rupees } from '../lib/format';
import type { PgSnap } from '../lib/saved';
import { Media } from './Media';
import { IPin, IStar } from './Icons';
import { SaveButton } from './SaveButton';

/** A PG card drawn from a saved snapshot (Saved, Recently viewed). */
export function SnapCard({ s }: { s: PgSnap }) {
  return (
    <article className="card pg-card">
      <div className="card-photo">
        <Media src={s.photo} kind="ROOM" seed={s.slug} alt={s.name} />
        <div className="badges">{s.verified ? <span className="chip chip-verified">Verified</span> : <span />}</div>
        <SaveButton snap={s} />
        {s.rating ? (
          <span className="rate-pill">
            <IStar /> {s.rating.toFixed(1)} <small>({s.ratingCount})</small>
          </span>
        ) : null}
      </div>
      <div className="card-body">
        <h3>{s.name}</h3>
        <div className="where">
          <IPin size={14} /> {s.where}
        </div>
        <div className="card-foot">
          {s.rentPaise !== null ? (
            <div className="rent">
              <b>{rupees(s.rentPaise)}</b> <span>/ month</span>
            </div>
          ) : (
            <span />
          )}
          <span className="view-pill">View details</span>
        </div>
      </div>
      <Link href={`/pg/${s.slug}`} className="card-link" aria-label={`Open ${s.name}`} />
    </article>
  );
}
