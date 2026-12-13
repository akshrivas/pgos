import { NextResponse, type NextRequest } from 'next/server';
import { STUDENT_NAME_COOKIE, firstName, relay, studentApi, studentToken, tooLarge } from '../../../../lib/student';

export async function GET(req: NextRequest) {
  if (!studentToken(req)) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
  return relay(await studentApi(req, '/me'));
}

export async function PUT(req: NextRequest) {
  const body = await req.text();
  if (tooLarge(body)) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  const res = await studentApi(req, '/me', { method: 'PUT', body });
  const out = await relay(res);
  if (res.ok) {
    const saved = JSON.parse(await out.clone().text()) as { name: string };
    out.cookies.set(STUDENT_NAME_COOKIE, encodeURIComponent(firstName(saved.name)), { secure: req.nextUrl.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: 60 * 24 * 3600 });
  }
  return out;
}
