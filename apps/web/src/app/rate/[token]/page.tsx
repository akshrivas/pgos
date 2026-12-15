import type { RatingScores } from '@pgos/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '../../../site';
import { RateForm } from './RateForm';

type Props = { params: Promise<{ token: string }> };

interface RatingLink {
  propertyName: string;
  city: string;
  firstName: string;
  food: 'NONE' | 'VEG' | 'VEG_NONVEG' | null;
  listingSlug: string | null;
  submitted: boolean;
  scores: RatingScores | null;
  comment: string;
}

export const metadata: Metadata = { title: 'Rate your PG', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

async function load(token: string): Promise<RatingLink | null> {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const res = await fetch(`${SITE.api}/v1/public/ratings/${token}`, { cache: 'no-store' });
  if (!res.ok) return null;
  return (await res.json()) as RatingLink;
}

/** Private rating page: the link comes from the PG owner on WhatsApp, one per stay. */
export default async function RatePage({ params }: Props) {
  const { token } = await params;
  const r = await load(token);
  if (!r) {
    return (
      <main className="wrap rate-page">
        <div className="block">
          <h1>This rating link does not work</h1>
          <p style={{ marginTop: 8 }}>Please ask your PG owner to send it again on WhatsApp.</p>
          <Link className="btn btn-ghost" href="/" style={{ marginTop: 16 }}>
            Go to {SITE.brand}
          </Link>
        </div>
      </main>
    );
  }
  return (
    <main className="wrap rate-page">
      <div className="block">
        <p className="eyebrow">Verified resident rating</p>
        <h1>
          Hi {r.firstName}, how is {r.propertyName}?
        </h1>
        <p style={{ marginTop: 8 }}>
          {r.submitted ? 'You have already rated it. You can change your rating below.' : 'Takes one minute. Tap the stars for each item.'}
        </p>
        <RateForm
          token={token}
          firstName={r.firstName}
          pgName={r.propertyName}
          hasFood={r.food !== null && r.food !== 'NONE'}
          initial={r.scores}
          initialComment={r.comment}
          listingSlug={r.listingSlug}
        />
      </div>
    </main>
  );
}
