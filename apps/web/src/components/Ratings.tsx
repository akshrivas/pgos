import { RATING_CATEGORIES } from '@pgos/shared';
import type { Ratings } from '../lib/api';
import { RATING_LABEL, ratingText } from '../lib/format';
import { SITE } from '../site';

/** Five stars filled to the score (0–5), for display only. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  return (
    <span className="stars" style={{ fontSize: size }} role="img" aria-label={`${ratingText(value)} out of 5`}>
      <span className="stars-empty">★★★★★</span>
      <span className="stars-full" style={{ width: `${pct}%` }}>
        ★★★★★
      </span>
    </span>
  );
}

/** Small "★ 4.3 (12)" badge for cards and the side panel. */
export function RatingBadge({ average, count }: { average: number; count: number }) {
  return (
    <span className="chip chip-rating" title={`${count} verified residents`}>
      ★ {ratingText(average)} <span className="chip-rating-count">({count})</span>
    </span>
  );
}

/** "Rated by residents" section on a PG page. Only shown once there are three ratings. */
export function RatingsBlock({ r, pgName }: { r: Ratings; pgName: string }) {
  return (
    <div className="block" id="ratings">
      <h2>Rated by residents</h2>
      <div className="rating-head">
        <div className="rating-big">{ratingText(r.average)}</div>
        <div>
          <Stars value={r.average} size={20} />
          <p className="rating-note">
            {r.count} verified residents · only students who actually stayed at {pgName} can rate, checked from the owner&apos;s own records on {SITE.brand}.
          </p>
        </div>
      </div>
      <div className="rating-bars">
        {RATING_CATEGORIES.filter((c) => r.categories[c] !== null).map((c) => (
          <div key={c} className="rating-bar">
            <span>{RATING_LABEL[c].label}</span>
            <span className="bar">
              <span style={{ width: `${((r.categories[c] ?? 0) / 5) * 100}%` }} />
            </span>
            <b>{ratingText(r.categories[c] ?? 0)}</b>
          </div>
        ))}
      </div>
      {r.reviews.filter((v) => v.comment || v.ownerReply).length ? (
        <div className="reviews">
          {r.reviews
            .filter((v) => v.comment || v.ownerReply)
            .map((v) => (
              <div key={v.id} className="review">
                <div className="review-top">
                  <Stars value={v.overall} size={14} />
                  <span>Verified resident · {v.month}</span>
                </div>
                {v.comment ? <p>{v.comment}</p> : null}
                {v.ownerReply ? (
                  <div className="owner-reply">
                    <b>Reply from the owner</b>
                    <p>{v.ownerReply}</p>
                  </div>
                ) : null}
              </div>
            ))}
        </div>
      ) : null}
    </div>
  );
}
