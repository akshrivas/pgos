import Link from 'next/link';
import { PARTNER_CATEGORIES } from '@pgos/shared';
import { LoginBanner } from '../components/BottomNav';
import { CityCard } from '../components/CityCard';
import { CategoryPic, IArrow, IBolt, IChat, IGift, IPin, IRupee, ISearch, IShield, IStar } from '../components/Icons';
import { ListingCard } from '../components/ListingCard';
import { MapArt } from '../components/MapArt';
import { RecentlyViewed } from '../components/RecentlyViewed';
import { searchAllCities, type ListingCardData } from '../lib/api';
import { CATEGORY, citySlug, rupees } from '../lib/format';
import { SITE } from '../site';

export const revalidate = 300;

/** Labels on the first cards, only when they are true. */
function badgeFor(l: ListingCardData, top: string | null, mostFree: string | null) {
  if (l.slug === top) return { label: 'Top rated', tone: 'top' as const };
  if (l.slug === mostFree) return { label: 'Most free beds', tone: 'hot' as const };
  return undefined;
}

export default async function Home() {
  const { cities, items } = await searchAllCities();
  const one = cities.length === 1 ? cities[0]!.city : null;
  const exploreHref = one ? `/${citySlug(one)}` : '/cities';
  const servicesHref = one ? `/${citySlug(one)}/services` : '/cities#services';
  const freeBeds = items.reduce((s, l) => s + l.summary.vacantBeds, 0);
  const rated = items.filter((l) => l.rating).sort((a, b) => b.rating!.average - a.rating!.average);
  const top = rated[0]?.slug ?? null;
  const most = [...items].sort((a, b) => b.summary.vacantBeds - a.summary.vacantBeds)[0];
  const mostFree = most && most.summary.vacantBeds > 0 ? most.slug : null;
  const featured = items.find((l) => l.summary.vacantBeds > 0 && l.summary.minRentPaise !== null);
  const popular = items.slice(0, 8);
  const services = PARTNER_CATEGORIES.filter((c) => c !== 'OTHER');
  const svcHref = (c: string) => (one ? `/${citySlug(one)}/services?category=${c}` : `/cities?service=${c}#services`);

  return (
    <main className="home">
      {/* ---------- Hero ---------- */}
      <section className="hero2">
        <div className="wrap hero2-grid">
          <div className="hero2-copy">
            <span className="hero2-kicker">
              <span className="live-dot" /> {freeBeds > 0 ? `${freeBeds} beds free right now` : 'Free beds update live'}
            </span>
            <h1>
              Settle in,
              <br />
              <span className="grad">anywhere.</span>
            </h1>
            <p className="hero2-lead">PGs, hostels and shared rooms with beds that are really free today. For students, working people and anyone new in town. Talk to the owner directly, no brokerage.</p>
            <form className="hero2-search" action="/search" method="get" role="search">
              <IPin size={22} className="hs-ico" />
              <input name="q" list="city-list" placeholder="City, area or PG name" aria-label="Where do you want to live? City, area or PG name" enterKeyHint="search" autoComplete="off" />
              <datalist id="city-list">
                {cities.map((c) => (
                  <option key={c.city} value={c.city} />
                ))}
              </datalist>
              <button className="btn btn-brand" type="submit">
                <ISearch size={19} />
                <span>Search</span>
              </button>
            </form>
            {cities.length ? (
              <div className="hero2-cities">
                <span>Popular:</span>
                {cities.slice(0, 6).map((c) => (
                  <Link key={c.city} href={`/${citySlug(c.city)}`}>
                    {c.city}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
          <div className="hero2-art" aria-hidden>
            <MapArt />
            {featured ? (
              <div className="map-card mc-1">
                <span className="mc-dot" />
                <div>
                  <b>{featured.summary.vacantBeds === 1 ? '1 bed free' : `${featured.summary.vacantBeds} beds free`}</b>
                  <small>
                    {featured.name} · {featured.locality || featured.city}
                  </small>
                </div>
                <span className="mc-price">{rupees(featured.summary.minRentPaise!)}</span>
              </div>
            ) : null}
            <div className="map-card mc-2">
              <IChat size={18} />
              <div>
                <b>Owner replied on WhatsApp</b>
                <small>No broker in between</small>
              </div>
            </div>
            <div className="map-card mc-3">
              <IShield size={18} />
              <b>Checked by our team</b>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        {/* ---------- What are you looking for ---------- */}
        <nav className="cats2" aria-label="What are you looking for">
          <Link href={exploreHref} className="cat2">
            <span className="cat2-ico c-coral">
              <CategoryPic kind="PG" size={34} uid="hc-pg" />
            </span>
            <span>PG &amp; hostel</span>
          </Link>
          {services.map((c) => (
            <Link key={c} href={svcHref(c)} className="cat2">
              <span className={`cat2-ico c-${c.toLowerCase()}`}>
                <CategoryPic kind={c} size={34} uid={`hc-${c}`} />
              </span>
              <span>{CATEGORY[c].plural}</span>
            </Link>
          ))}
        </nav>

        {/* ---------- Cities ---------- */}
        {cities.length ? (
          <section className="hsec">
            <div className="hsec-head">
              <div>
                <h2>Where are you moving?</h2>
                <p className="hsec-sub">Pick a city to see places with free beds today.</p>
              </div>
              {cities.length > 6 ? (
                <Link href="/cities" className="view-all">
                  All cities <IArrow size={17} />
                </Link>
              ) : null}
            </div>
            <div className="city-grid">
              {cities.slice(0, 6).map((c) => (
                <CityCard key={c.city} city={c.city} listings={c.listings} />
              ))}
            </div>
          </section>
        ) : null}

        {/* ---------- Popular ---------- */}
        {popular.length ? (
          <section className="hsec">
            <div className="hsec-head">
              <div>
                <h2>Popular right now</h2>
                <p className="hsec-sub">Places people are looking at, with live free beds.</p>
              </div>
              <Link href={exploreHref} className="view-all">
                View all <IArrow size={17} />
              </Link>
            </div>
            <div className="hscroll">
              {popular.map((l) => (
                <ListingCard key={l.slug} l={l} badge={badgeFor(l, top, mostFree)} />
              ))}
            </div>
          </section>
        ) : null}

        {/* ---------- Highlights ---------- */}
        <div className="banners">
          <Link href={exploreHref} className="banner b-night">
            <div className="banner-copy">
              <span className="banner-tag">
                <IRupee size={15} /> Zero brokerage
              </span>
              <h2>
                Move in <span>without a broker</span>
              </h2>
              <p>See what is free, then talk to the owner yourself.</p>
              <span className="btn btn-light">
                Find a place <IArrow size={18} />
              </span>
            </div>
            <div className="banner-art">
              <CategoryPic kind="PG" size={130} uid="bn-pg" />
            </div>
          </Link>
          <Link href="/my" className="banner b-coral">
            <div className="banner-copy">
              <span className="banner-tag">
                <IGift size={15} /> Bring a friend
              </span>
              <h2>
                Rent off when <span>a friend joins</span>
              </h2>
              <p>Share your invite from {SITE.myName}. Many places reward you when they move in.</p>
              <span className="btn btn-light">
                Open {SITE.myName} <IArrow size={18} />
              </span>
            </div>
            <div className="banner-art">
              <CategoryPic kind="ESSENTIALS" size={120} uid="bn-gift" />
            </div>
          </Link>
          <Link href={servicesHref} className="banner b-mint">
            <div className="banner-copy">
              <span className="banner-tag">
                <IBolt size={15} /> Daily life, sorted
              </span>
              <h2>
                Food, laundry &amp; <span>more nearby</span>
              </h2>
              <p>Mess, tiffin, laundry and study spaces near your place.</p>
              <span className="btn btn-light">
                See services <IArrow size={18} />
              </span>
            </div>
            <div className="banner-art">
              <CategoryPic kind="MESS" size={120} uid="bn-mess" />
            </div>
          </Link>
        </div>

        {/* ---------- Who it's for ---------- */}
        <section className="hsec">
          <div className="hsec-head">
            <h2>Made for everyone who moves</h2>
          </div>
          <div className="who">
            <div>
              <span className="who-emoji" aria-hidden>
                🎓
              </span>
              <b>Students</b>
              <small>Near your college or coaching, with food and a quiet room to study.</small>
            </div>
            <div>
              <span className="who-emoji" aria-hidden>
                💼
              </span>
              <b>Working people</b>
              <small>Close to the office, Wi-Fi and laundry, no long lease.</small>
            </div>
            <div>
              <span className="who-emoji" aria-hidden>
                🧳
              </span>
              <b>New in town</b>
              <small>Settle in fast. Ask, visit and move in the same week.</small>
            </div>
          </div>
        </section>

        {/* ---------- Trust ---------- */}
        <div className="trust">
          <div>
            <IShield size={24} />
            <span>Checked listings</span>
          </div>
          <div>
            <IRupee size={24} />
            <span>₹0 brokerage</span>
          </div>
          <div>
            <IChat size={24} />
            <span>Owner on WhatsApp</span>
          </div>
          <div>
            <IStar size={24} />
            <span>Real resident ratings</span>
          </div>
        </div>

        <LoginBanner />

        <RecentlyViewed />

        {/* ---------- How it works ---------- */}
        <section className="hsec">
          <div className="hsec-head">
            <h2>From search to your own bed</h2>
          </div>
          <div className="steps3">
            <div>
              <span className="n">1</span>
              <b>See what is really free</b>
              <small>Free beds come straight from the owner&apos;s register.</small>
            </div>
            <div>
              <span className="n">2</span>
              <b>Talk to the owner</b>
              <small>One enquiry or a WhatsApp. No broker, no fee.</small>
            </div>
            <div>
              <span className="n">3</span>
              <b>Manage it in {SITE.myName}</b>
              <small>Rent, receipts, deposit and mess, all in one place.</small>
            </div>
          </div>
        </section>

        {/* ---------- Owners ---------- */}
        <section className="owners-cta">
          <div>
            <h2>Have a PG, hostel or service?</h2>
            <p>Fill empty beds from {SITE.brand}, in any city. PG owners also get a free app for rent, receipts and dues.</p>
          </div>
          <div className="acts">
            <Link className="btn btn-brand" href="/partner">
              List your place
            </Link>
            <a className="btn btn-outline-light" href={SITE.ownerApp}>
              PG owner app
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
