import { NextResponse, type NextRequest } from 'next/server';
import { citySlug } from '../../lib/format';

/** The home search form: /search?city=Kota&q=allen → /kota?q=allen */
export function GET(req: NextRequest) {
  const city = req.nextUrl.searchParams.get('city')?.trim() || 'Kota';
  const q = req.nextUrl.searchParams.get('q')?.trim();
  const url = new URL(`/${citySlug(city)}`, req.url);
  if (q) url.searchParams.set('q', q);
  return NextResponse.redirect(url, 303);
}
