import { NextResponse, type NextRequest } from 'next/server';
import { REF_COOKIE } from '../../../lib/referral';
import { studentToken } from '../../../lib/student';
import { SITE } from '../../../site';

/** Forwards an enquiry (PG or service partner) to the API server to server (no browser CORS needed). */
export async function POST(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug') ?? '';
  const kind = req.nextUrl.searchParams.get('kind') === 'partner' ? 'partners' : 'listings';
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
  let body = await req.text();
  if (body.length > 4000) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  // A friend who came through a tenant's referral link: pass the code on (the API ignores it for other PGs).
  const ref = req.cookies.get(REF_COOKIE)?.value;
  if (kind === 'listings' && ref && /^[A-Za-z0-9]{4,16}$/.test(ref)) {
    try {
      body = JSON.stringify({ ...(JSON.parse(body) as object), referralCode: ref });
    } catch {
      // Not JSON: send as is and let the API refuse it.
    }
  }
  // A signed-in student's enquiry is linked to their account (shown under "My enquiries").
  const token = studentToken(req);
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(token ? { 'x-student-token': token } : {}) };
  const res = await fetch(`${SITE.api}/v1/public/${kind}/${slug}/enquiries`, { method: 'POST', headers, body, cache: 'no-store' });
  return new NextResponse(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
}
