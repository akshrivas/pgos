import { PARTNER_CATEGORIES, type PartnerCategory } from '@pgos/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CategoryNav } from '../../../components/CategoryNav';
import { PartnerCard } from '../../../components/PartnerCard';
import { SearchBar, one, type SP } from '../../../components/SearchBar';
import { searchPartners } from '../../../lib/api';
import { CATEGORY, cityName } from '../../../lib/format';

type Props = { params: Promise<{ city: string }>; searchParams: Promise<SP> };

const pick = (v?: string): PartnerCategory | null => (PARTNER_CATEGORIES as readonly string[]).includes(v ?? '') ? (v as PartnerCategory) : null;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const city = cityName(slug);
  const cat = pick(one(await searchParams, 'category'));
  const what = cat ? CATEGORY[cat].plural : 'Mess, tiffin, laundry and study spaces';
  return {
    title: `${what} in ${city} for students`,
    description: `${what} near PGs and coaching centres in ${city}. Prices, timings and WhatsApp, checked by our team.`,
    alternates: { canonical: cat ? `/${slug}/services?category=${cat}` : `/${slug}/services` },
  };
}

export default async function ServicesPage({ params, searchParams }: Props) {
  const { city: slug } = await params;
  const raw = await searchParams;
  const sp = (k: string) => one(raw, k);
  const city = cityName(slug);
  const cat = pick(sp('category'));
  // Prices are only comparable inside one category (a meal vs a kg of laundry).
  const sorts = [
    { value: 'RECOMMENDED', label: 'Recommended' },
    ...(cat ? [{ value: 'PRICE_ASC', label: 'Price: low to high' }, { value: 'PRICE_DESC', label: 'Price: high to low' }] : []),
    { value: 'NEWEST', label: 'Newest' },
  ];
  const qs = new URLSearchParams({ city });
  if (cat) qs.set('category', cat);
  if (sp('q')) qs.set('q', sp('q')!);
  if (sp('verified') === 'on') qs.set('verified', 'true');
  if (sp('open') === 'on') qs.set('available', 'true');
  const sort = sp('sort');
  if (sort && sorts.some((o) => o.value === sort)) qs.set('sort', sort);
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
          {sp('q') ? ` · matching “${sp('q')}”` : ''}
        </p>
      </div>
      <SearchBar sp={raw} sorts={sorts} label="Search services" placeholder="Name, area or item" />
      <form className="chips-filter" method="get" aria-label="Filters">
        {cat ? <input type="hidden" name="category" value={cat} /> : null}
        {sp('q') ? <input type="hidden" name="q" value={sp('q')} /> : null}
        {sp('sort') ? <input type="hidden" name="sort" value={sp('sort')} /> : null}
        <label className="check">
          <input type="checkbox" name="verified" defaultChecked={sp('verified') === 'on'} /> Verified only
        </label>
        <label className="check">
          <input type="checkbox" name="open" defaultChecked={sp('open') === 'on'} /> Taking customers now
        </label>
        <button className="btn btn-ghost" type="submit">
          Apply
        </button>
      </form>
      <div className="cards">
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
