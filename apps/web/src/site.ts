/** Brand and addresses for the customer website. Change the name here (or NEXT_PUBLIC_BRAND). */
export const SITE = {
  brand: process.env.NEXT_PUBLIC_BRAND ?? 'Settle',
  tagline: 'Settle in, anywhere',
  /** The signed-in visitor's own page (rent, receipts, mess) at /my. */
  myName: 'My Stay',
  /** Where this website is served, for links and the sitemap. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3100').replace(/\/$/, ''),
  /** The PG Manager API: public listings and the legal pages. */
  api: (process.env.API_URL ?? 'https://pgos-virid.vercel.app').replace(/\/$/, ''),
  /** Where PG owners sign up. */
  ownerApp: (process.env.NEXT_PUBLIC_OWNER_APP_URL ?? 'https://pgos-virid.vercel.app').replace(/\/$/, ''),
  /** Demo site: sample PGs. A banner says so, and WhatsApp never opens a chat with a listed number. */
  demo: process.env.NEXT_PUBLIC_DEMO === 'true',
  /** The sample-data banner; NEXT_PUBLIC_DEMO_BANNER=false hides it while keeping the demo safeguards. */
  demoBanner: process.env.NEXT_PUBLIC_DEMO === 'true' && process.env.NEXT_PUBLIC_DEMO_BANNER !== 'false',
};

/** In demo mode, WhatsApp opens the share sheet with the message instead of a chat with a sample (possibly real) number. */
export function safeWhatsApp(url: string): string {
  if (!SITE.demo) return url;
  const text = new URL(url).searchParams.get('text') ?? '';
  return `https://wa.me/?text=${encodeURIComponent(`[Demo] ${text}`)}`;
}
