import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Logo } from '../components/Cover';
import { StudentNav } from '../components/StudentNav';
import { SITE } from '../site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.brand} · ${SITE.tagline}`, template: `%s · ${SITE.brand}` },
  description: 'PGs and hostels with live free beds, plus mess, tiffin, laundry and study spaces for students. Talk to owners on WhatsApp. No brokerage.',
  openGraph: { siteName: SITE.brand, type: 'website' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0F5C55' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="header">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={`${SITE.brand} home`}>
              <Logo />
              <BrandName />
            </Link>
            <nav>
              <Link className="link" href="/kota/services">
                Mess &amp; services
              </Link>
              <a className="link" href={SITE.ownerApp}>
                For PG owners
              </a>
              <Link className="btn btn-ghost" href="/partner">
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
              <Link href="/kota">PGs in Kota</Link>
              <Link href="/kota/services">Mess, tiffin and more</Link>
              <a href={SITE.ownerApp}>For PG owners</a>
              <Link href="/partner">List your business</Link>
              <a href={`${SITE.api}/terms`}>Terms</a>
              <a href={`${SITE.api}/privacy`}>Privacy</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}

/** "Kota Nest" with the second word in brand colour. */
function BrandName() {
  const [first, ...rest] = SITE.brand.split(' ');
  return (
    <span>
      {first}
      {rest.length ? <b> {rest.join(' ')}</b> : null}
    </span>
  );
}
