import Link from 'next/link';
import { getCities } from '../lib/api';
import { citySlug } from '../lib/format';
import { SITE } from '../site';

export const revalidate = 300;

export default async function Home() {
  const cities = await getCities().catch(() => []);
  const options = cities.length ? cities : [{ city: 'Kota', listings: 0 }];
  return (
    <main>
      <section className="hero">
        <div className="wrap">
          <h1>
            Find a PG with <em>free beds today</em>, not last month.
          </h1>
          <p className="lead">Free beds update live from the owner&apos;s own records. See rent, food and facilities, then talk to the owner on WhatsApp. No brokerage.</p>
          <form className="search" action="/search" method="get">
            <select name="city" aria-label="City" defaultValue={options[0]!.city}>
              {options.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city}
                </option>
              ))}
            </select>
            <input name="q" placeholder="Area, coaching or landmark (e.g. Coral Park, Allen)" aria-label="Area or landmark" />
            <button className="btn btn-brand" type="submit">
              Search
            </button>
          </form>
          <div className="trust">
            <div>
              <b>Live free beds</b>
              <span>Updated the moment a tenant checks in or out.</span>
            </div>
            <div>
              <b>No brokerage</b>
              <span>Talk to the owner directly. Rent goes straight to them.</span>
            </div>
            <div>
              <b>For parents too</b>
              <span>Many PGs send receipts and updates to parents on WhatsApp.</span>
            </div>
          </div>
        </div>
      </section>

      {cities.length ? (
        <section className="section">
          <div className="wrap">
            <h2>Browse by city</h2>
            <div className="cities">
              {cities.map((c) => (
                <Link key={c.city} href={`/${citySlug(c.city)}`} className="city">
                  <b>{c.city}</b>
                  <span>{c.listings === 1 ? '1 PG' : `${c.listings} PGs and hostels`}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="section">
        <div className="wrap">
          <div className="owners">
            <div>
              <h2>Run a PG or hostel?</h2>
              <p>Manage rent, receipts and dues in one app, and fill empty beds from this site. Free to start.</p>
            </div>
            <a className="btn btn-brand" href={SITE.ownerApp}>
              List your PG
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
