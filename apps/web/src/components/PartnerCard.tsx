import Link from 'next/link';
import type { Partner } from '../lib/api';
import { CATEGORY, priceLabel } from '../lib/format';

export function PartnerCard({ p }: { p: Partner }) {
  const price = priceLabel(p.priceFromPaise, p.priceUnit);
  return (
    <Link href={`/service/${p.slug}`} className="card">
      <div className="card-photo">{p.photos[0] ? <img src={p.photos[0]} alt={p.businessName} loading="lazy" /> : <span aria-hidden>{CATEGORY[p.category].icon}</span>}</div>
      <div className="card-body">
        <div className="card-top">
          <div>
            <h3>{p.businessName}</h3>
            <div className="where">
              {CATEGORY[p.category].one} · {[p.locality, p.city].filter(Boolean).join(', ')}
            </div>
          </div>
          {price ? (
            <div className="price">
              <b>{price.split(' / ')[0]}</b>
              <span>from, per {price.split(' / ')[1]}</span>
            </div>
          ) : null}
        </div>
        {p.headline ? <p style={{ color: 'var(--soft)' }}>{p.headline}</p> : null}
        <div className="chips">
          {p.verified ? <span className="chip chip-verified">Verified</span> : null}
          {p.available ? <span className="chip chip-live">Taking new students</span> : <span className="chip chip-full">Full right now</span>}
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
