import { NextResponse, type NextRequest } from 'next/server';
import { SITE } from '../../../site';

/** "Become a partner": forwards the application to the API. */
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (body.length > 6000) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  const res = await fetch(`${SITE.api}/v1/public/partners/apply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, cache: 'no-store' });
  return new NextResponse(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
}
