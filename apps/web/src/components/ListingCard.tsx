import Link from 'next/link';
import type { ListingCardData } from '../lib/api';
import { AMENITY_LABEL, FOOD_LABEL, GENDER_LABEL, rupees } from '../lib/format';

export function ListingCard({ l }: { l: ListingCardData }) {
  const s = l.summary;
  return (
    <Link href={`/pg/${l.slug}`} className="card">
      <div className="card-photo">{l.photo ? <img src={l.photo} alt={l.name} loading="lazy" /> : <span aria-hidden>{l.name.charAt(0)}</span>}</div>
      <div className="card-body">
        <div className="card-top">
          <div>
            <h3>{l.name}</h3>
            <div className="where">
              {[l.locality, l.city].filter(Boolean).join(', ')} · {GENDER_LABEL[l.gender]}
            </div>
          </div>
          {s.minRentPaise !== null ? (
            <div className="price">
              <b>{rupees(s.minRentPaise)}</b>
              <span>from, per month</span>
            </div>
          ) : null}
        </div>
        {l.headline ? <p style={{ color: 'var(--soft)' }}>{l.headline}</p> : null}
        <div className="chips">
          {l.verified ? <span className="chip chip-verified">Verified</span> : null}
          {s.vacantBeds > 0 ? <span className="chip chip-live">{s.vacantBeds === 1 ? '1 bed free now' : `${s.vacantBeds} beds free now`}</span> : <span className="chip chip-full">Full right now</span>}
          {s.hasAc ? <span className="chip">AC rooms</span> : null}
          {l.food !== 'NONE' ? <span className="chip">{FOOD_LABEL[l.food]}</span> : null}
          {l.amenities
            .filter((a) => a !== 'AC' && a !== 'FOOD')
            .slice(0, 3)
            .map((a) => (
              <span key={a} className="chip">
                {AMENITY_LABEL[a]}
              </span>
            ))}
        </div>
        {l.nearby.length ? <div className="where">📍 {l.nearby.join(' · ')}</div> : null}
      </div>
    </Link>
  );
}
