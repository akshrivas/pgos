import type { MetadataRoute } from 'next';
import { getCities, getPartnerCities, searchListings, searchPartners } from '../lib/api';
import { citySlug } from '../lib/format';
import { SITE } from '../site';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cities = await getCities().catch(() => []);
  const out: MetadataRoute.Sitemap = [{ url: SITE.url, changeFrequency: 'daily', priority: 1 }];
  for (const c of cities) {
    out.push({ url: `${SITE.url}/${citySlug(c.city)}`, changeFrequency: 'hourly', priority: 0.9 });
    const r = await searchListings(new URLSearchParams({ city: c.city })).catch(() => ({ items: [] }));
    for (const l of r.items) out.push({ url: `${SITE.url}/pg/${l.slug}`, changeFrequency: 'daily', priority: 0.8 });
  }
  out.push({ url: `${SITE.url}/partner`, changeFrequency: 'monthly', priority: 0.5 });
  const partnerCities = [...new Set((await getPartnerCities().catch(() => [])).map((c) => c.city))];
  for (const city of partnerCities) {
    out.push({ url: `${SITE.url}/${citySlug(city)}/services`, changeFrequency: 'daily', priority: 0.7 });
    const r = await searchPartners(new URLSearchParams({ city })).catch(() => ({ items: [] }));
    for (const p of r.items) out.push({ url: `${SITE.url}/service/${p.slug}`, changeFrequency: 'weekly', priority: 0.6 });
  }
  return out;
}
