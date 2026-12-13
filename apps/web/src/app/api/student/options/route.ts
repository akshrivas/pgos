import { NextResponse } from 'next/server';
import { SITE } from '../../../../site';

/** Which sign-in buttons to show: Google when a client id is set, demo sign-in on the demo site. */
export async function GET() {
  const api = await fetch(`${SITE.api}/v1/public/students/options`, { next: { revalidate: 300 } })
    .then((r) => (r.ok ? (r.json() as Promise<{ google: boolean; demo: boolean }>) : null))
    .catch(() => null);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';
  return NextResponse.json({ google: !!clientId && !!api?.google, googleClientId: clientId || null, demo: !!api?.demo && SITE.demo });
}
