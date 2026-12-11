import { PARTNER_CATEGORIES, type PartnerCategory } from '@pgos/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CategoryNav } from '../../../components/CategoryNav';
import { PartnerCard } from '../../../components/PartnerCard';
import { searchPartners } from '../../../lib/api';
import { CATEGORY, cityName } from '../../../lib/format';

type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | undefined>> };

const pick = (v?: string): PartnerCategory | null => (PARTNER_CATEGORIES as readonly string[]).includes(v ?? '') ? (v as PartnerCategory) : null;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const city = cityName(slug);
  const cat = pick((await searchParams).category);
  const what = cat ? CATEGORY[cat].plural : 'Mess, tiffin, laundry and study spaces';
  return {
    title: `${what} in ${city} for students`,
    description: `${what} near PGs and coaching centres in ${city}. Prices, timings and WhatsApp, checked by our team.`,
    alternates: { canonical: cat ? `/${slug}/services?category=${cat}` : `/${slug}/services` },
  };
}

export default async function ServicesPage({ params, searchParams }: Props) {
  const { city: slug } = await params;
  const sp = await searchParams;
  const city = cityName(slug);
  const cat = pick(sp.category);
  const qs = new URLSearchParams({ city });
  if (cat) qs.set('category', cat);
  if (sp.q) qs.set('q', sp.q);
  const data = await searchPartners(qs).catch(() => ({ city, category: cat, count: 0, items: [] }));
  const title = cat ? `${CATEGORY[cat].plural} in ${city}` : `Student services in ${city}`;

  return (
    <main className="wrap">
      <CategoryNav city={slug} active={cat ?? 'ALL'} />
      <div className="results-head">
        <h1>{title}</h1>
        <p>
          {data.count === 1 ? '1 place' : `${data.count} places`}
          {cat ? ` · ${CATEGORY[cat].blurb}` : ' · mess, tiffin, laundry, study spaces and more'}
          {sp.q ? ` · matching “${sp.q}”` : ''}
        </p>
      </div>
      <form className="inline-search" method="get">
        {cat ? <input type="hidden" name="category" value={cat} /> : null}
        <input type="text" name="q" defaultValue={sp.q ?? ''} placeholder="Area or name (e.g. Indra Vihar)" aria-label="Area or name" />
        <button className="btn btn-ink" type="submit">
          Search
        </button>
      </form>
      <div className="cards" style={{ marginTop: 16 }}>
        {data.items.length ? (
          data.items.map((p) => <PartnerCard key={p.slug} p={p} />)
        ) : (
          <div className="empty">
            <b style={{ color: 'var(--ink)' }}>No {cat ? CATEGORY[cat].plural.toLowerCase() : 'services'} listed here yet.</b>
            <p>
              Run one? <Link href="/partner" style={{ color: 'var(--brand)', fontWeight: 600 }}>List it for free</Link> and students in {city} can find you.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
