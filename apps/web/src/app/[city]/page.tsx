import Link from 'next/link';
import type { Metadata } from 'next';
import { CategoryNav } from '../../components/CategoryNav';
import { ListingCard } from '../../components/ListingCard';
import { Keep, SearchBar, all, one, type SP } from '../../components/SearchBar';
import { searchListings } from '../../lib/api';
import { AMENITY_LABEL, cityName, rupees } from '../../lib/format';
import type { ListingAmenity } from '@pgos/shared';

type Props = { params: Promise<{ city: string }>; searchParams: Promise<SP> };

const SORTS = [
  { value: 'RECOMMENDED', label: 'Recommended' },
  { value: 'RENT_ASC', label: 'Rent: low to high' },
  { value: 'RENT_DESC', label: 'Rent: high to low' },
  { value: 'RATING', label: 'Top rated' },
  { value: 'FREE_BEDS', label: 'Most free beds' },
];
const SORT_KEYS = SORTS.map((s) => s.value);
/** Amenity filters worth a checkbox (AC and food have their own). */
const AMENS: ListingAmenity[] = ['WIFI', 'LAUNDRY', 'POWER_BACKUP', 'HOT_WATER', 'STUDY_ROOM', 'CCTV', 'WARDEN', 'GYM'];

const RENTS = [5000, 6000, 7000, 8000, 10000, 12000, 15000];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const city = cityName((await params).city);
  return {
    title: `PGs and hostels in ${city} with free beds`,
    description: `Verified PGs and hostels in ${city}. Live free beds, rent, food and facilities. Talk to the owner on WhatsApp, no brokerage.`,
    alternates: { canonical: `/${(await params).city}` },
  };
}

export default async function CityPage({ params, searchParams }: Props) {
  const { city: slug } = await params;
  const raw = await searchParams;
  const city = cityName(slug);
  const sp = (k: string) => one(raw, k);
  const qs = new URLSearchParams({ city });
  if (sp('q')) qs.set('q', sp('q')!);
  if (sp('gender')) qs.set('gender', sp('gender')!);
  if (Number(sp('maxRent')) > 0) qs.set('maxRentPaise', String(Number(sp('maxRent')) * 100));
  if (sp('sharing')) qs.set('sharing', sp('sharing')!);
  if (sp('ac') === 'on') qs.set('ac', 'true');
  if (sp('food') === 'on') qs.set('food', 'true');
  if (sp('free') === 'on') qs.set('vacantOnly', 'true');
  if (sp('verified') === 'on') qs.set('verified', 'true');
  if (sp('rated') === 'on') qs.set('minRating', '4');
  const amens = all(raw, 'am').filter((a): a is ListingAmenity => (AMENS as string[]).includes(a));
  if (amens.length) qs.set('amenities', amens.join(','));
  const sort = sp('sort');
  if (sort && SORT_KEYS.includes(sort)) qs.set('sort', sort);
  const data = await searchListings(qs).catch(() => ({ city, count: 0, items: [] }));
  const free = data.items.reduce((s, l) => s + l.summary.vacantBeds, 0);
  const active = ['gender', 'maxRent', 'sharing', 'ac', 'food', 'free', 'verified', 'rated'].filter((k) => sp(k)).length + amens.length;

  return (
    <main className="wrap">
      <CategoryNav city={slug} active="PG" />
      <div className="results-head">
        <h1>PGs and hostels in {city}</h1>
        <p>
          {data.count === 1 ? '1 place' : `${data.count} places`} · {free === 1 ? '1 bed free now' : `${free} beds free now`}
          {sp('q') ? ` · matching “${sp('q')}”` : ''}
        </p>
      </div>
      <SearchBar sp={raw} sorts={SORTS} label="Search PGs" placeholder="PG name or area" />
      <div className="layout">
        <Filters sp={raw} amens={amens} className="filters-desktop" />
        <details className="filters-mobile">
          <summary className="btn btn-ghost btn-block">Filters{active ? ` · ${active} on` : ''}</summary>
          <Filters sp={raw} amens={amens} />
        </details>
        <div className="cards">
          {data.items.length ? (
            data.items.map((l) => <ListingCard key={l.slug} l={l} />)
          ) : (
            <div className="empty">
              <b style={{ color: 'var(--ink)' }}>No PGs match these filters yet.</b>
              <p>Try a wider budget, another word, or remove a filter. New PGs join every week.</p>
              <p>
                <Link href={`/${slug}`} style={{ color: 'var(--brand)', fontWeight: 600 }}>
                  Clear search and filters
                </Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function Filters({ sp: raw, amens, className = '' }: { sp: SP; amens: ListingAmenity[]; className?: string }) {
  const idp = className ? 'd-' : 'm-';
  const sp = (k: string) => one(raw, k);
  return (
    <form className={`filters ${className}`} method="get" aria-label="Filters">
      <Keep sp={raw} except={['gender', 'maxRent', 'sharing', 'free', 'ac', 'food', 'verified', 'rated', 'am']} />
      <label htmlFor={`${idp}gender`}>For</label>
      <select id={`${idp}gender`} name="gender" defaultValue={sp('gender') ?? ''}>
        <option value="">Anyone</option>
        <option value="BOYS">Boys</option>
        <option value="GIRLS">Girls</option>
      </select>
      <label htmlFor={`${idp}maxRent`}>Budget per month</label>
      <select id={`${idp}maxRent`} name="maxRent" defaultValue={sp('maxRent') ?? ''}>
        <option value="">Any budget</option>
        {RENTS.map((r) => (
          <option key={r} value={r}>
            Up to {rupees(r * 100)}
          </option>
        ))}
      </select>
      <label htmlFor={`${idp}sharing`}>Room</label>
      <select id={`${idp}sharing`} name="sharing" defaultValue={sp('sharing') ?? ''}>
        <option value="">Any</option>
        <option value="1">Single</option>
        <option value="2">2 sharing</option>
        <option value="3">3 sharing</option>
        <option value="4">4 sharing</option>
      </select>
      <label className="check">
        <input type="checkbox" name="free" defaultChecked={sp('free') === 'on'} /> Free beds only
      </label>
      <label className="check">
        <input type="checkbox" name="ac" defaultChecked={sp('ac') === 'on'} /> AC rooms
      </label>
      <label className="check">
        <input type="checkbox" name="food" defaultChecked={sp('food') === 'on'} /> Food included
      </label>
      <label className="check">
        <input type="checkbox" name="verified" defaultChecked={sp('verified') === 'on'} /> Verified PGs only
      </label>
      <label className="check">
        <input type="checkbox" name="rated" defaultChecked={sp('rated') === 'on'} /> Rated 4★ and above
      </label>
      <p className="filters-sub">Facilities</p>
      <div className="amen">
        {AMENS.map((a) => (
          <label key={a} className="check">
            <input type="checkbox" name="am" value={a} defaultChecked={amens.includes(a)} /> {AMENITY_LABEL[a]}
          </label>
        ))}
      </div>
      <button className="btn btn-ink btn-block" type="submit">
        Show results
      </button>
    </form>
  );
}
