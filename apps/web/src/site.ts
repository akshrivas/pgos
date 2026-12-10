/** Brand and addresses for the customer website. Change the name here (or NEXT_PUBLIC_BRAND). */
export const SITE = {
  brand: process.env.NEXT_PUBLIC_BRAND ?? 'Viraj Stays',
  tagline: 'Find a PG with free beds today',
  /** Where this website is served, for links and the sitemap. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3100').replace(/\/$/, ''),
  /** The PG Manager API: public listings and the legal pages. */
  api: (process.env.API_URL ?? 'https://pgos-virid.vercel.app').replace(/\/$/, ''),
  /** Where PG owners sign up. */
  ownerApp: (process.env.NEXT_PUBLIC_OWNER_APP_URL ?? 'https://pgos-virid.vercel.app').replace(/\/$/, ''),
};
