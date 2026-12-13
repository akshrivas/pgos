import { NextResponse, type NextRequest } from 'next/server';
import { signInResponse, studentApi, tooLarge } from '../../../../lib/student';

/** Google Identity Services hands the page an ID token; the API checks it and opens a session. */
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (tooLarge(body)) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  const { credential } = (JSON.parse(body || '{}') ?? {}) as { credential?: string };
  return signInResponse(req, await studentApi(req, '/google', { method: 'POST', body: JSON.stringify({ idToken: credential ?? '', consent: true }) }));
}
