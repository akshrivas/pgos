import type { MetadataRoute } from 'next';
import { getCities, searchListings } from '../lib/api';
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
  return out;
}
