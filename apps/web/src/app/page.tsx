import Link from 'next/link';
import { getCities } from '../lib/api';
import { PARTNER_CATEGORIES } from '@pgos/shared';
import { CATEGORY, citySlug } from '../lib/format';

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

      <section className="section">
        <div className="wrap">
          <h2>Everything a student needs in {options[0]!.city}</h2>
          <div className="tiles">
            <Link href={`/${citySlug(options[0]!.city)}`} className="tile tile-main">
              <span aria-hidden>🏠</span>
              <b>PGs &amp; hostels</b>
              <small>Live free beds</small>
            </Link>
            {PARTNER_CATEGORIES.filter((c) => c !== 'OTHER').map((c) => (
              <Link key={c} href={`/${citySlug(options[0]!.city)}/services?category=${c}`} className="tile">
                <span aria-hidden>{CATEGORY[c].icon}</span>
                <b>{CATEGORY[c].plural}</b>
                <small>{CATEGORY[c].blurb}</small>
              </Link>
            ))}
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
              <h2>Run a PG, mess or student service?</h2>
              <p>PG owners manage rent, receipts and dues in one app and fill empty beds from this site. Mess, tiffin, laundry and libraries reach students here. Free to start.</p>
            </div>
            <Link className="btn btn-brand" href="/partner">
              List your business
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
