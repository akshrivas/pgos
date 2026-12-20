import Link from 'next/link';
import type { ListingCardData } from '../lib/api';
import { FOOD_LABEL, GENDER_LABEL, rupees } from '../lib/format';
import { snapOf } from '../lib/snap';
import { IPin, IStar } from './Icons';
import { Media } from './Media';
import { SaveButton } from './SaveButton';

/** PG card: photo with live free beds and a heart, then name, area, rent. The whole card opens the PG. */
export function ListingCard({ l, badge }: { l: ListingCardData; badge?: { label: string; tone: 'hot' | 'top' } }) {
  const s = l.summary;
  const feature = s.hasAc ? 'AC rooms' : l.amenities.includes('WIFI') ? 'Wi-Fi' : l.food !== 'NONE' ? FOOD_LABEL[l.food].replace(' food', '') : null;
  return (
    <article className="card pg-card">
      <div className="card-photo">
        <Media src={l.photo} kind="ROOM" seed={l.slug} alt={l.name} />
        <div className="badges">
          {badge ? (
            <span className={`chip chip-${badge.tone}`}>{badge.label}</span>
          ) : l.verified ? (
            <span className="chip chip-verified">Verified</span>
          ) : (
            <span />
          )}
        </div>
        <SaveButton snap={snapOf(l)} />
        <div className="photo-foot">
          {l.rating ? (
            <span className="rate-pill">
              <IStar /> {l.rating.average.toFixed(1)} <small>({l.rating.count})</small>
            </span>
          ) : null}
          {s.vacantBeds > 0 ? <span className="beds-pill">{s.vacantBeds === 1 ? '1 bed free' : `${s.vacantBeds} beds free`}</span> : <span className="beds-pill full">Full now</span>}
        </div>
      </div>
      <div className="card-body">
        <h3>{l.name}</h3>
        <div className="where">
          <IPin size={14} /> {[l.locality, l.city].filter(Boolean).join(', ')}
        </div>
        <div className="card-meta">
          <span>{GENDER_LABEL[l.gender]}</span>
          {feature ? <span className="feat">{feature}</span> : null}
          {badge && l.verified ? <span className="feat v">Verified</span> : null}
        </div>
        <div className="card-foot">
          {s.minRentPaise !== null ? (
            <div className="rent">
              <b>{rupees(s.minRentPaise)}</b> <span>/ month</span>
            </div>
          ) : (
            <span />
          )}
          <span className="view-pill">View details</span>
        </div>
      </div>
      <Link href={`/pg/${l.slug}`} className="card-link" aria-label={`Open ${l.name}`} />
    </article>
  );
}
