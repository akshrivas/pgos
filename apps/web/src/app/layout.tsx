import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Logo } from '../components/Cover';
import { BottomNav } from '../components/BottomNav';
import { StudentNav } from '../components/StudentNav';
import { SITE } from '../site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.brand} · ${SITE.tagline}`, template: `%s · ${SITE.brand}` },
  description: 'PGs, hostels and shared rooms with live free beds in any city, for students and working people. Mess, tiffin and laundry nearby. Talk to owners on WhatsApp. No brokerage.',
  openGraph: { siteName: SITE.brand, type: 'website' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#16142E' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Sora:wght@600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="header">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={`${SITE.brand} home`}>
              <Logo />
              <BrandName tagline />
            </Link>
            <nav>
              <Link className="link" href="/cities">
                Find a place
              </Link>
              <Link className="link" href="/cities#services">
                Food &amp; services
              </Link>
              <Link className="link" href="/saved">
                Saved
              </Link>
              <a className="link" href={SITE.ownerApp}>
                For owners
              </a>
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
              <p>Rooms with live free beds in any city, plus food, laundry and study spaces nearby. Rent is paid directly to the owner; we never take a cut.</p>
              <p style={{ marginTop: 18 }}>© {new Date().getFullYear()} {SITE.brand}</p>
            </div>
            <nav>
              <Link href="/cities">Find a place</Link>
              <Link href="/cities#services">Food and services</Link>
              <a href={SITE.ownerApp}>For PG owners</a>
              <Link href="/partner">List your business</Link>
              <a href={`${SITE.api}/terms`}>Terms</a>
              <a href={`${SITE.api}/privacy`}>Privacy</a>
            </nav>
          </div>
        </footer>
        <BottomNav />
      </body>
    </html>
  );
}

/** The brand word, with an optional tagline under it. */
function BrandName({ tagline }: { tagline?: boolean }) {
  return (
    <span className="brand-name">
      <span>{SITE.brand}</span>
      {tagline ? <small>{SITE.tagline}</small> : null}
    </span>
  );
}
