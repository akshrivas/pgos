import type { Metadata } from 'next';
import { CategoryNav } from '../../components/CategoryNav';
import { ListingCard } from '../../components/ListingCard';
import { searchListings } from '../../lib/api';
import { cityName, rupees } from '../../lib/format';

type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | undefined>> };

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
  const sp = await searchParams;
  const city = cityName(slug);
  const qs = new URLSearchParams({ city });
  if (sp.q) qs.set('q', sp.q);
  if (sp.gender) qs.set('gender', sp.gender);
  if (sp.maxRent) qs.set('maxRentPaise', String(Number(sp.maxRent) * 100));
  if (sp.sharing) qs.set('sharing', sp.sharing);
  if (sp.ac === 'on') qs.set('ac', 'true');
  if (sp.food === 'on') qs.set('food', 'true');
  if (sp.free === 'on') qs.set('vacantOnly', 'true');
  const data = await searchListings(qs).catch(() => ({ city, count: 0, items: [] }));
  const free = data.items.reduce((s, l) => s + l.summary.vacantBeds, 0);
  const active = ['q', 'gender', 'maxRent', 'sharing', 'ac', 'food', 'free'].filter((k) => sp[k]).length;

  return (
    <main className="wrap">
      <CategoryNav city={slug} active="PG" />
      <div className="results-head">
        <h1>PGs and hostels in {city}</h1>
        <p>
          {data.count === 1 ? '1 place' : `${data.count} places`} · {free === 1 ? '1 bed free now' : `${free} beds free now`}
          {sp.q ? ` · matching “${sp.q}”` : ''}
        </p>
      </div>
      <div className="layout">
        <Filters sp={sp} className="filters-desktop" />
        <details className="filters-mobile">
          <summary className="btn btn-ghost btn-block">Filters{active ? ` · ${active} on` : ''}</summary>
          <Filters sp={sp} />
        </details>
        <div className="cards">
          {data.items.length ? (
            data.items.map((l) => <ListingCard key={l.slug} l={l} />)
          ) : (
            <div className="empty">
              <b style={{ color: 'var(--ink)' }}>No PGs match these filters yet.</b>
              <p>Try a wider budget or remove a filter. New PGs join every week.</p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function Filters({ sp, className = '' }: { sp: Record<string, string | undefined>; className?: string }) {
  const idp = className ? 'd-' : 'm-';
  return (
    <form className={`filters ${className}`} method="get" aria-label="Filters">
      <label htmlFor={`${idp}q`}>Area or landmark</label>
      <input id={`${idp}q`} type="text" name="q" defaultValue={sp.q ?? ''} placeholder="Coral Park, Allen…" />
      <label htmlFor={`${idp}gender`}>For</label>
      <select id={`${idp}gender`} name="gender" defaultValue={sp.gender ?? ''}>
        <option value="">Anyone</option>
        <option value="BOYS">Boys</option>
        <option value="GIRLS">Girls</option>
      </select>
      <label htmlFor={`${idp}maxRent`}>Budget per month</label>
      <select id={`${idp}maxRent`} name="maxRent" defaultValue={sp.maxRent ?? ''}>
        <option value="">Any budget</option>
        {RENTS.map((r) => (
          <option key={r} value={r}>
            Up to {rupees(r * 100)}
          </option>
        ))}
      </select>
      <label htmlFor={`${idp}sharing`}>Room</label>
      <select id={`${idp}sharing`} name="sharing" defaultValue={sp.sharing ?? ''}>
        <option value="">Any</option>
        <option value="1">Single</option>
        <option value="2">2 sharing</option>
        <option value="3">3 sharing</option>
        <option value="4">4 sharing</option>
      </select>
      <label className="check">
        <input type="checkbox" name="free" defaultChecked={sp.free === 'on'} /> Free beds only
      </label>
      <label className="check">
        <input type="checkbox" name="ac" defaultChecked={sp.ac === 'on'} /> AC rooms
      </label>
      <label className="check">
        <input type="checkbox" name="food" defaultChecked={sp.food === 'on'} /> Food included
      </label>
      <button className="btn btn-ink btn-block" type="submit">
        Show results
      </button>
    </form>
  );
}
