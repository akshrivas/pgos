import { NextResponse, type NextRequest } from 'next/server';
import { clearStudentCookies, studentApi } from '../../../../lib/student';

export async function POST(req: NextRequest) {
  await studentApi(req, '/logout', { method: 'POST' }).catch(() => null);
  return clearStudentCookies(NextResponse.json({ ok: true }));
}
