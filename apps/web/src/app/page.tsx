import Link from 'next/link';
import { PARTNER_CATEGORIES } from '@pgos/shared';
import { LoginBanner } from '../components/BottomNav';
import { HeroArt } from '../components/HeroArt';
import { CategoryPic, IArrow, IBolt, IChat, IChevron, IFilter, IGift, IPin, IRupee, ISearch, IShield, IStar, IUsers } from '../components/Icons';
import { ListingCard } from '../components/ListingCard';
import { RecentlyViewed } from '../components/RecentlyViewed';
import { getCities, searchListings, type ListingCardData } from '../lib/api';
import { CATEGORY, citySlug } from '../lib/format';
import { SITE } from '../site';

export const revalidate = 300;

const TILE_TONE: Record<string, string> = {
  PG: 't-violet',
  MESS: 't-peach',
  TIFFIN: 't-rose',
  LAUNDRY: 't-sky',
  LIBRARY: 't-mint',
  TRANSPORT: 't-amber',
  ESSENTIALS: 't-lilac',
};

/** Labels on the first cards, only when they are true. */
function badgeFor(l: ListingCardData, top: string | null, mostFree: string | null) {
  if (l.slug === top) return { label: 'Top rated', tone: 'top' as const };
  if (l.slug === mostFree) return { label: 'Most free beds', tone: 'hot' as const };
  return undefined;
}

export default async function Home() {
  const cities = await getCities().catch(() => []);
  const options = cities.length ? cities : [{ city: 'Kota', listings: 0 }];
  const city = options[0]!.city;
  const slug = citySlug(city);
  const list = await searchListings(new URLSearchParams({ city })).catch(() => ({ city, count: 0, items: [] as ListingCardData[] }));
  const items = list.items;
  const freeBeds = items.reduce((s, l) => s + l.summary.vacantBeds, 0);
  const rated = items.filter((l) => l.rating).sort((a, b) => b.rating!.average - a.rating!.average);
  const top = rated[0]?.slug ?? null;
  const mostFree = [...items].sort((a, b) => b.summary.vacantBeds - a.summary.vacantBeds)[0];
  const trending = items.slice(0, 8);
  const services = PARTNER_CATEGORIES.filter((c) => c !== 'OTHER');

  return (
    <main className="home">
      {/* ---------- Hero ---------- */}
      <section className="h-hero">
        <div className="wrap h-hero-grid">
          <div className="h-hero-copy">
            <details className="city-pill">
              <summary>
                <IPin size={16} /> {city} <IChevron size={15} />
              </summary>
              <div className="city-menu">
                {options.map((c) => (
                  <Link key={c.city} href={`/${citySlug(c.city)}`}>
                    <b>{c.city}</b>
                    <small>{c.listings === 1 ? '1 PG' : `${c.listings} PGs`}</small>
                  </Link>
                ))}
              </div>
            </details>
            <h1>
              Find your perfect
              <br />
              <span className="hl">PG in {city}!</span>
            </h1>
            <p className="h-sub">Safe · Live free beds · ₹0 brokerage</p>
            <form className="h-search" action="/search" method="get" role="search">
              <input type="hidden" name="city" value={city} />
              <ISearch size={22} className="h-search-ico" />
              <input name="q" placeholder="Search PG, area or coaching…" aria-label="Search PGs by name, area or landmark" enterKeyHint="search" />
              <Link href={`/${slug}`} className="h-filter" aria-label="Filters">
                <IFilter size={20} />
                <span>Filter</span>
              </Link>
            </form>
          </div>
          <div className="h-hero-art">
            <HeroArt />
            {freeBeds > 0 ? (
              <div className="h-float">
                <span className="live-dot" />
                <div>
                  <b>{freeBeds} beds free now</b>
                  <small>Live from owners&apos; registers</small>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="wrap">
        {/* ---------- Categories ---------- */}
        <nav className="h-cats" aria-label="What are you looking for">
          <Link href={`/${slug}`} className={`h-cat ${TILE_TONE.PG}`}>
            <CategoryPic kind="PG" size={46} uid="hc-pg" />
            <span>PG &amp; Hostel</span>
          </Link>
          {services.map((c) => (
            <Link key={c} href={`/${slug}/services?category=${c}`} className={`h-cat ${TILE_TONE[c]}`}>
              <CategoryPic kind={c} size={46} uid={`hc-${c}`} />
              <span>{CATEGORY[c].plural}</span>
            </Link>
          ))}
        </nav>

        {/* ---------- Offer banners ---------- */}
        <div className="banners" aria-label="Highlights">
          <Link href={`/${slug}`} className="banner b-violet">
            <div className="banner-copy">
              <span className="banner-tag">
                <IShield size={15} /> Special for students
              </span>
              <h2>
                Book a PG in <span>{city}</span>
              </h2>
              <p>Live free beds · Talk to the owner · ₹0 brokerage</p>
              <span className="btn btn-yellow">
                Explore now <IArrow size={18} />
              </span>
            </div>
            <div className="banner-art">
              <CategoryPic kind="PG" size={150} uid="bn-pg" />
            </div>
          </Link>
          <Link href="/my" className="banner b-sunset">
            <div className="banner-copy">
              <span className="banner-tag">
                <IGift size={15} /> Bring a friend
              </span>
              <h2>
                Get <span>rent off</span> for every friend
              </h2>
              <p>Invite friends from My Kota. Many PGs give a reward when they join.</p>
              <span className="btn btn-yellow">
                Open My Kota <IArrow size={18} />
              </span>
            </div>
            <div className="banner-art">
              <CategoryPic kind="ESSENTIALS" size={140} uid="bn-gift" />
            </div>
          </Link>
          <Link href={`/${slug}/services?category=MESS`} className="banner b-teal">
            <div className="banner-copy">
              <span className="banner-tag">
                <IBolt size={15} /> Near your PG
              </span>
              <h2>
                Mess, tiffin &amp; <span>laundry</span>
              </h2>
              <p>Monthly plans from verified local partners.</p>
              <span className="btn btn-yellow">
                See services <IArrow size={18} />
              </span>
            </div>
            <div className="banner-art">
              <CategoryPic kind="MESS" size={140} uid="bn-mess" />
            </div>
          </Link>
        </div>

        {/* ---------- Trending ---------- */}
        {trending.length ? (
          <section className="hsec">
            <div className="hsec-head">
              <h2>
                <span className="hsec-ico fire" aria-hidden>
                  🔥
                </span>
                Trending in {city}
              </h2>
              <Link href={`/${slug}`} className="view-all">
                View all <IArrow size={17} />
              </Link>
            </div>
            <div className="hscroll">
              {trending.map((l) => (
                <ListingCard key={l.slug} l={l} badge={badgeFor(l, top, mostFree && mostFree.summary.vacantBeds > 0 ? mostFree.slug : null)} />
              ))}
            </div>
          </section>
        ) : null}

        {/* ---------- Trust strip ---------- */}
        <div className="trust">
          <div>
            <IShield size={24} />
            <span>
              Checked
              <br />
              listings
            </span>
          </div>
          <div>
            <IRupee size={24} />
            <span>
              ₹0
              <br />
              brokerage
            </span>
          </div>
          <div>
            <IChat size={24} />
            <span>
              Owner on
              <br />
              WhatsApp
            </span>
          </div>
          <div>
            <IStar size={24} />
            <span>
              Real resident
              <br />
              ratings
            </span>
          </div>
        </div>

        {/* ---------- More services ---------- */}
        <section className="hsec">
          <div className="hsec-head">
            <h2>
              <span className="hsec-ico" aria-hidden style={{ color: '#5B2EE5' }}>
                <IUsers />
              </span>
              Explore more services
            </h2>
            <Link href={`/${slug}/services`} className="view-all">
              View all <IArrow size={17} />
            </Link>
          </div>
          <div className="svc-grid">
            {services.map((c) => (
              <Link key={c} href={`/${slug}/services?category=${c}`} className={`svc ${TILE_TONE[c]}`}>
                <CategoryPic kind={c} size={40} uid={`sv-${c}`} />
                <b>{CATEGORY[c].one === 'Library / study space' ? 'Library access' : CATEGORY[c].one}</b>
                <small>{CATEGORY[c].blurb}</small>
              </Link>
            ))}
          </div>
        </section>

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
              <b>Manage it in My Kota</b>
              <small>Rent, receipts, deposit and mess, all in one place.</small>
            </div>
          </div>
        </section>

        {/* ---------- Owners ---------- */}
        <section className="owners-cta">
          <div>
            <h2>Run a PG, mess or student service?</h2>
            <p>Fill empty beds and seats from {SITE.brand}. PG owners also get a free app for rent, receipts, dues and parents.</p>
          </div>
          <div className="acts">
            <Link className="btn btn-yellow" href="/partner">
              List your business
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
