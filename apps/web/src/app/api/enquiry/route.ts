import { NextResponse, type NextRequest } from 'next/server';
import { studentToken } from '../../../lib/student';
import { SITE } from '../../../site';

/** Forwards an enquiry (PG or service partner) to the API server to server (no browser CORS needed). */
export async function POST(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug') ?? '';
  const kind = req.nextUrl.searchParams.get('kind') === 'partner' ? 'partners' : 'listings';
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
  const body = await req.text();
  if (body.length > 4000) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  // A signed-in student's enquiry is linked to their account (shown under "My enquiries").
  const token = studentToken(req);
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(token ? { 'x-student-token': token } : {}) };
  const res = await fetch(`${SITE.api}/v1/public/${kind}/${slug}/enquiries`, { method: 'POST', headers, body, cache: 'no-store' });
  return new NextResponse(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
}
