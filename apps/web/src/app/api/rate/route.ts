import { NextResponse, type NextRequest } from 'next/server';
import { SITE } from '../../../site';

/** Forwards a resident's rating (private link token) to the API, server to server. */
export async function PUT(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') ?? '';
  if (!/^[\w-]{20,64}$/.test(token)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
  const body = await req.text();
  if (body.length > 4000) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  const res = await fetch(`${SITE.api}/v1/public/ratings/${token}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body, cache: 'no-store' });
  return new NextResponse(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
}
