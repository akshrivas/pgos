import { NextResponse, type NextRequest } from 'next/server';
import { SITE } from '../../../site';

/** Forwards an enquiry (PG or service partner) to the API server to server (no browser CORS needed). */
export async function POST(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug') ?? '';
  const kind = req.nextUrl.searchParams.get('kind') === 'partner' ? 'partners' : 'listings';
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
  const body = await req.text();
  if (body.length > 4000) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  const res = await fetch(`${SITE.api}/v1/public/${kind}/${slug}/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, cache: 'no-store' });
  return new NextResponse(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
}
