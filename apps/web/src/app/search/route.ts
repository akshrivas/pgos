import { NextResponse, type NextRequest } from 'next/server';
import { getCities } from '../../lib/api';
import { citySlug } from '../../lib/format';

/**
 * The home search box. "Jaipur", "girls pg jaipur" or "malviya nagar" all work:
 * a city named in the words picks that city and the rest becomes the search;
 * otherwise we search every city (/cities?q=…).
 */
export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get('q') ?? '').trim();
  const picked = req.nextUrl.searchParams.get('city')?.trim();
  const cities = (await getCities().catch(() => [])).map((c) => c.city);
  let city = picked && cities.some((c) => c.toLowerCase() === picked.toLowerCase()) ? picked : null;
  let q = raw;
  if (!city) {
    const lower = ` ${raw.toLowerCase()} `;
    const hit = [...cities].sort((a, b) => b.length - a.length).find((c) => lower.includes(` ${c.toLowerCase()} `));
    if (hit) {
      city = hit;
      q = raw.replace(new RegExp(`\\b${hit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '').replace(/\s+/g, ' ').trim();
    }
  }
  if (!city && cities.length === 1 && raw) city = cities[0]!;
  const url = new URL(city ? `/${citySlug(city)}` : '/cities', req.url);
  if (q) url.searchParams.set('q', q);
  return NextResponse.redirect(url, 303);
}
