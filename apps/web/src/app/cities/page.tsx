import type { Metadata } from 'next';
import Link from 'next/link';
import { PARTNER_CATEGORIES, type PartnerCategory } from '@pgos/shared';
import { CityCard } from '../../components/CityCard';
import { CategoryPic } from '../../components/Icons';
import { ListingCard } from '../../components/ListingCard';
import { one, type SP } from '../../components/SearchBar';
import { searchAllCities } from '../../lib/api';
import { CATEGORY, citySlug } from '../../lib/format';
import { SITE } from '../../site';

export const metadata: Metadata = {
  title: 'PGs and hostels in every city',
  description: `Find PGs, hostels and shared rooms with live free beds in any city on ${SITE.brand}. No brokerage.`,
  alternates: { canonical: '/cities' },
};

type Props = { searchParams: Promise<SP> };

export default async function CitiesPage({ searchParams }: Props) {
  const sp = await searchParams;
  const q = one(sp, 'q')?.trim() ?? '';
  const service = one(sp, 'service') as PartnerCategory | undefined;
  const { cities, items } = await searchAllCities(q ? { q } : {});
  const services = PARTNER_CATEGORIES.filter((c) => c !== 'OTHER');
  return (
    <main className="wrap page-pad">
      <div className="results-head">
        <h1>{q ? `Places matching “${q}”` : 'Find a place in any city'}</h1>
        <p>{q ? (items.length === 1 ? '1 place across all cities' : `${items.length} places across all cities`) : cities.length === 1 ? '1 city so far, more joining every week' : `${cities.length} cities so far, more joining every week`}</p>
      </div>
      <form className="searchbar" action="/search" method="get" role="search">
        <div className="searchbar-q">
          <input type="search" name="q" defaultValue={q} placeholder="City, area or PG name" aria-label="City, area or PG name" enterKeyHint="search" />
          <button className="btn btn-ink" type="submit">
            Search
          </button>
        </div>
      </form>

      {q ? (
        <div className="cards">
          {items.length ? (
            items.map((l) => <ListingCard key={l.slug} l={l} />)
          ) : (
            <div className="empty">
              <b style={{ color: 'var(--ink)' }}>Nothing matches “{q}” yet.</b>
              <p>Try a city name or a nearby landmark. New places join every week.</p>
            </div>
          )}
        </div>
      ) : null}

      <section className="hsec">
        <div className="hsec-head">
          <h2>{q ? 'Browse by city' : 'Cities'}</h2>
        </div>
        <div className="city-grid">
          {cities.map((c) => (
            <CityCard key={c.city} city={c.city} listings={c.listings} />
          ))}
        </div>
      </section>

      <section className="hsec" id="services">
        <div className="hsec-head">
          <div>
            <h2>Food, laundry and more</h2>
            <p className="hsec-sub">Pick a service, then your city.</p>
          </div>
        </div>
        <div className="svc-city">
          {services.map((c) => (
            <div key={c} className={`svc-row${service === c ? ' on' : ''}`}>
              <span className={`cat2-ico c-${c.toLowerCase()}`}>
                <CategoryPic kind={c} size={30} uid={`ci-${c}`} />
              </span>
              <b>{CATEGORY[c].plural}</b>
              <span className="svc-links">
                {cities.map((city) => (
                  <Link key={city.city} href={`/${citySlug(city.city)}/services?category=${c}`}>
                    {city.city}
                  </Link>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
