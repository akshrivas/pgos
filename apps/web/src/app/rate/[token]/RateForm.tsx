'use client';

import { RATING_CATEGORIES, RATING_COMMENT_MAX, type RatingCategory, type RatingScores } from '@pgos/shared';
import Link from 'next/link';
import { useState } from 'react';
import { RATING_LABEL } from '../../../lib/format';

const WORDS = ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Excellent'];

function StarInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="star-input" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} – ${WORDS[n]}`} className={n <= value ? 'on' : ''} onClick={() => onChange(n)}>
          ★
        </button>
      ))}
      <span className="star-word">{value ? WORDS[value] : ''}</span>
    </div>
  );
}

/** The resident's rating form (by private link). Food can be skipped when the PG serves none. */
export function RateForm({ token, firstName, pgName, hasFood, initial, initialComment, listingSlug }: {
  token: string;
  firstName: string;
  pgName: string;
  hasFood: boolean;
  initial: RatingScores | null;
  initialComment: string;
  listingSlug: string | null;
}) {
  const cats = RATING_CATEGORIES.filter((c) => c !== 'FOOD' || hasFood || (initial?.FOOD ?? null) !== null);
  const [scores, setScores] = useState<Partial<Record<RatingCategory, number>>>(() => {
    const s: Partial<Record<RatingCategory, number>> = {};
    if (initial) for (const c of RATING_CATEGORIES) if (initial[c]) s[c] = initial[c]!;
    return s;
  });
  const [comment, setComment] = useState(initialComment);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const missing = cats.filter((c) => c !== 'FOOD' && !scores[c]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (missing.length) return;
    setState('sending');
    const body = {
      scores: { HYGIENE: scores.HYGIENE, FOOD: scores.FOOD ?? null, SAFETY: scores.SAFETY, STUDY: scores.STUDY, MAINTENANCE: scores.MAINTENANCE, VALUE: scores.VALUE },
      comment: comment.trim(),
    };
    const res = await fetch(`/api/rate?token=${encodeURIComponent(token)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    setState(res?.ok ? 'done' : 'error');
  }

  if (state === 'done') {
    return (
      <div className="ok rate-done">
        <h2>Thank you, {firstName}!</h2>
        <p>Your rating helps other students choose the right PG. You can open this link again any time to change it.</p>
        <Link className="btn btn-brand" href={listingSlug ? `/pg/${listingSlug}` : '/'} style={{ marginTop: 14 }}>
          {listingSlug ? `See ${pgName}` : 'Find PGs'}
        </Link>
      </div>
    );
  }

  return (
    <form className="rate-form" onSubmit={submit}>
      {cats.map((c) => (
        <div key={c} className="rate-row">
          <div>
            <b>{RATING_LABEL[c].label}</b>
            <span>{c === 'FOOD' ? `${RATING_LABEL[c].hint} (skip if you did not eat here)` : RATING_LABEL[c].hint}</span>
          </div>
          <StarInput label={RATING_LABEL[c].label} value={scores[c] ?? 0} onChange={(v) => setScores((s) => ({ ...s, [c]: v }))} />
        </div>
      ))}
      <label className="field">
        Anything other students should know? (optional)
        <textarea
          value={comment}
          maxLength={RATING_COMMENT_MAX}
          onChange={(e) => setComment(e.target.value)}
          placeholder="What did you like? What could be better? Please do not write names or phone numbers."
          rows={4}
        />
      </label>
      <p className="rate-privacy">Your name is never shown. The owner sees ratings only once there are at least three, so nobody can tell which one is yours.</p>
      {state === 'error' ? <div className="err">Could not save right now. Please try again.</div> : null}
      <button className="btn btn-brand btn-block" disabled={missing.length > 0 || state === 'sending'}>
        {state === 'sending' ? 'Saving…' : missing.length ? `Rate ${missing.length} more ${missing.length === 1 ? 'item' : 'items'}` : initial ? 'Update my rating' : 'Submit rating'}
      </button>
    </form>
  );
}
