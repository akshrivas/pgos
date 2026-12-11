import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { SITE } from '../site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.brand} · ${SITE.tagline}`, template: `%s · ${SITE.brand}` },
  description: 'PGs and hostels with live free beds, plus mess, tiffin, laundry and study spaces for students. Talk to owners on WhatsApp. No brokerage.',
  openGraph: { siteName: SITE.brand, type: 'website' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#047857' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="header">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={`${SITE.brand} home`}>
              <span className="logo-mark" aria-hidden>
                ◆
              </span>
              {SITE.brand}
            </Link>
            <nav>
              <Link className="btn btn-ghost" href="/partner">
                List your business
              </Link>
            </nav>
          </div>
        </header>
        {SITE.demo ? (
          <div className="demo-bar" role="note">
            Demo site: these PGs are sample data to show how {SITE.brand} works. They are not real places.
          </div>
        ) : null}
        {children}
        <footer className="footer">
          <div className="wrap">
            <span>
              © {new Date().getFullYear()} {SITE.brand}. Rent is paid directly to the PG owner; we never take a cut.
            </span>
            <nav>
              <a href={`${SITE.api}/terms`}>Terms</a>
              <a href={`${SITE.api}/privacy`}>Privacy</a>
              <a href={SITE.ownerApp}>For PG owners</a>
              <Link href="/partner">For partners</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
