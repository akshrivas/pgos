import Link from 'next/link';
import type { Partner } from '../lib/api';
import { CATEGORY, priceLabel } from '../lib/format';
import { Media } from './Media';

export function PartnerCard({ p }: { p: Partner }) {
  const price = priceLabel(p.priceFromPaise, p.priceUnit);
  return (
    <Link href={`/service/${p.slug}`} className="card pg-card">
      <div className="card-photo">
        <Media src={p.photos[0]} kind={p.category} seed={p.slug} alt={p.businessName} />
        <div className="badges">
          {p.available ? <span className="chip chip-live">Taking new students</span> : <span className="chip chip-full">Full right now</span>}
          {p.verified ? <span className="chip chip-verified">Verified</span> : null}
        </div>
        <span className="tag">
          {CATEGORY[p.category].icon} {CATEGORY[p.category].one}
        </span>
      </div>
      <div className="card-body">
        <div className="card-top">
          <div>
            <h3>{p.businessName}</h3>
            <div className="where">{[p.locality, p.city].filter(Boolean).join(', ')}</div>
          </div>
          {price ? (
            <div className="price">
              <b>{price.split(' / ')[0]}</b>
              <span>per {price.split(' / ')[1]}</span>
            </div>
          ) : null}
        </div>
        {p.headline ? <p style={{ color: 'var(--soft)' }}>{p.headline}</p> : null}
        <div className="chips">
          {p.offerings.slice(0, 2).map((o) => (
            <span key={o} className="chip">
              {o}
            </span>
          ))}
        </div>
        {p.timings ? <div className="where">🕒 {p.timings}</div> : null}
      </div>
    </Link>
  );
}
