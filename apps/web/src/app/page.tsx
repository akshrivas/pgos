import Link from 'next/link';
import { PARTNER_CATEGORIES } from '@pgos/shared';
import { Cover } from '../components/Cover';
import { getCities } from '../lib/api';
import { CATEGORY, citySlug } from '../lib/format';
import { SITE } from '../site';

export const revalidate = 300;

export default async function Home() {
  const cities = await getCities().catch(() => []);
  const options = cities.length ? cities : [{ city: 'Kota', listings: 0 }];
  const city = options[0]!.city;
  const total = cities.reduce((s, c) => s + c.listings, 0);
  return (
    <main>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <span className="eyebrow">
              <i /> Free beds update live from the owner&apos;s register
            </span>
            <h1>
              Your home in {city}, <em>sorted</em>.
            </h1>
            <p className="lead">PGs and hostels with beds that are really free today, plus mess, tiffin, laundry and study spaces nearby. Talk to owners directly on WhatsApp. No brokerage, ever.</p>
            <form className="search" action="/search" method="get">
              <select name="city" aria-label="City" defaultValue={city}>
                {options.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}
                  </option>
                ))}
              </select>
              <input name="q" placeholder="PG name, area or coaching, e.g. Coral Park" aria-label="PG name, area or landmark" />
              <button className="btn btn-brand" type="submit">
                Find a PG
              </button>
            </form>
            <div className="hero-stats">
              <div>
                <b>{total || '—'}</b> PGs and hostels
              </div>
              <div>
                <b>₹0</b> brokerage
              </div>
              <div>
                <b>Live</b> free beds
              </div>
            </div>
          </div>
          <div className="collage" aria-hidden>
            <div className="ph p1">
              <Cover kind="ROOM" seed="hero-room-a" />
            </div>
            <div className="ph p2">
              <Cover kind="MESS" seed="hero-thali" />
            </div>
            <div className="ph p3">
              <Cover kind="LIBRARY" seed="hero-study-b" />
            </div>
            <div className="float f1">
              <span className="dot" style={{ background: 'var(--brand-soft)' }}>
                🛏️
              </span>
              <div>
                <b>10 beds free now</b>
                <small>Coral Park · updated today</small>
              </div>
            </div>
            <div className="float f3">
              <span className="dot" style={{ background: 'var(--accent-soft)' }}>
                🧾
              </span>
              <div>
                <b>Receipt sent to parent</b>
                <small>on WhatsApp</small>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="kicker">One place for student life</span>
              <h2>Everything a student needs in {city}</h2>
            </div>
          </div>
          <div className="tiles">
            <Link href={`/${citySlug(city)}`} className="tile tile-main">
              <Cover kind="ROOM" seed="tile-room" />
              <div className="t">
                <b>PGs &amp; hostels</b>
                <small>Live free beds, rent and food</small>
              </div>
            </Link>
            {PARTNER_CATEGORIES.filter((c) => c !== 'OTHER').map((c) => (
              <Link key={c} href={`/${citySlug(city)}/services?category=${c}`} className="tile">
                <Cover kind={c} seed={`tile-${c}`} />
                <div className="t">
                  <b>{CATEGORY[c].plural}</b>
                  <small>{CATEGORY[c].blurb}</small>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="kicker">How it works</span>
              <h2>From search to your own bed in a day</h2>
            </div>
          </div>
          <div className="how">
            <div>
              <span className="n">1</span>
              <b>See what is really free</b>
              <span>Free beds come straight from the owner&apos;s register, so a full PG shows as full.</span>
            </div>
            <div>
              <span className="n">2</span>
              <b>Talk to the owner</b>
              <span>Send one enquiry or message on WhatsApp. No broker in between, no fee.</span>
            </div>
            <div>
              <span className="n">3</span>
              <b>Parents stay in the loop</b>
              <span>Many PGs send rent receipts and night attendance updates to parents on WhatsApp.</span>
            </div>
          </div>
        </div>
      </section>

      {cities.length > 1 ? (
        <section className="section">
          <div className="wrap">
            <h2 style={{ marginBottom: 16 }}>Browse by city</h2>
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
              <p>Fill empty beds and seats from {SITE.brand}. PG owners also get a free app for rent, receipts, dues and parents.</p>
              <div className="acts">
                <Link className="btn btn-accent" href="/partner">
                  List your business
                </Link>
                <a className="btn btn-ghost" href={SITE.ownerApp}>
                  Open the PG owner app
                </a>
              </div>
            </div>
            <ul>
              <li>Free beds update by themselves</li>
              <li>Rent receipts on WhatsApp, to parents too</li>
              <li>Enquiries come straight to your phone</li>
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
