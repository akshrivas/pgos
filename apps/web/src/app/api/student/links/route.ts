import { NextResponse, type NextRequest } from 'next/server';
import { relay, studentApi, studentToken, tooLarge } from '../../../../lib/student';

/** Claims a connect link (from the PG owner, mess or laundry) for the signed-in student. */
export async function POST(req: NextRequest) {
  if (!studentToken(req)) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
  const body = await req.text();
  if (tooLarge(body)) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  return relay(await studentApi(req, '/me/links', { method: 'POST', body }));
}
