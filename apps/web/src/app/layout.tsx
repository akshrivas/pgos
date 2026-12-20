import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Logo } from '../components/Cover';
import { BottomNav } from '../components/BottomNav';
import { StudentNav } from '../components/StudentNav';
import { getCities } from '../lib/api';
import { citySlug } from '../lib/format';
import { SITE } from '../site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.brand} · ${SITE.tagline}`, template: `%s · ${SITE.brand}` },
  description: 'PGs and hostels with live free beds, plus mess, tiffin, laundry and study spaces for students. Talk to owners on WhatsApp. No brokerage.',
  openGraph: { siteName: SITE.brand, type: 'website' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#5B2EE5' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cities = await getCities().catch(() => []);
  const city = citySlug(cities[0]?.city ?? 'Kota');
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="header">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={`${SITE.brand} home`}>
              <Logo />
              <BrandName tagline />
            </Link>
            <nav>
              <Link className="link" href={`/${city}`}>
                PGs
              </Link>
              <Link className="link" href={`/${city}/services`}>
                Mess &amp; services
              </Link>
              <a className="link" href={SITE.ownerApp}>
                For PG owners
              </a>
              <Link className="link" href="/saved">
                Saved
              </Link>
              <Link className="btn btn-ghost hide-sm" href="/partner">
                List your business
              </Link>
              <StudentNav />
            </nav>
          </div>
        </header>
        {SITE.demoBanner ? (
          <div className="demo-bar" role="note">
            Demo site: these PGs are sample data to show how {SITE.brand} works. They are not real places.
          </div>
        ) : null}
        {children}
        <footer className="footer">
          <div className="wrap">
            <div>
              <Link href="/" className="logo">
                <Logo />
                <BrandName />
              </Link>
              <p>Rooms with live free beds, food, laundry and study spaces for students. Rent is paid directly to the owner; we never take a cut.</p>
              <p style={{ marginTop: 18 }}>© {new Date().getFullYear()} {SITE.brand}</p>
            </div>
            <nav>
              <Link href={`/${city}`}>PGs and hostels</Link>
              <Link href={`/${city}/services`}>Mess, tiffin and more</Link>
              <a href={SITE.ownerApp}>For PG owners</a>
              <Link href="/partner">List your business</Link>
              <a href={`${SITE.api}/terms`}>Terms</a>
              <a href={`${SITE.api}/privacy`}>Privacy</a>
            </nav>
          </div>
        </footer>
        <BottomNav city={city} />
      </body>
    </html>
  );
}

/** "Kota Nest" with the second word in marigold, and an optional small tagline under it. */
function BrandName({ tagline }: { tagline?: boolean }) {
  const [first, ...rest] = SITE.brand.split(' ');
  return (
    <span className="brand-name">
      <span>
        {first}
        {rest.length ? <b>{rest.join(' ')}</b> : null}
      </span>
      {tagline ? <small>Stay · Study · Grow</small> : null}
    </span>
  );
}
