import { NextResponse, type NextRequest } from 'next/server';
import { REF_COOKIE, REF_INFO_COOKIE } from '../../../lib/referral';
import { SITE } from '../../../site';

const MONTH = 60 * 60 * 24 * 30;

/**
 * A tenant's referral link (/r/K7MQ2XPA). Remembers the code for 30 days, so an enquiry the friend
 * sends to that PG is credited to the tenant, and opens the PG's page.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const home = new URL('/', req.url);
  if (!/^[A-Za-z0-9]{4,16}$/.test(code)) return NextResponse.redirect(home);
  const res = await fetch(`${SITE.api}/v1/public/referrals/${encodeURIComponent(code)}`, { cache: 'no-store' }).catch(() => null);
  const info = res?.ok ? ((await res.json()) as { code: string; firstName: string; listingSlug: string | null; active: boolean }) : null;
  if (!info?.listingSlug || !info.active) return NextResponse.redirect(home);
  const out = NextResponse.redirect(new URL(`/pg/${info.listingSlug}`, req.url));
  out.cookies.set(REF_COOKIE, info.code, { httpOnly: true, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:', path: '/', maxAge: MONTH });
  // Readable so the PG page can say who invited them (first name only).
  out.cookies.set(REF_INFO_COOKIE, `${info.listingSlug}|${info.firstName}`, { sameSite: 'lax', secure: req.nextUrl.protocol === 'https:', path: '/', maxAge: MONTH });
  return out;
}
