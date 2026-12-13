import { NextResponse, type NextRequest } from 'next/server';
import { signInResponse, studentApi, tooLarge } from '../../../../lib/student';

/** Demo site only: sign in with just a name (the API refuses unless DEMO_MODE is on). */
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (tooLarge(body)) return NextResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 });
  const { name } = (JSON.parse(body || '{}') ?? {}) as { name?: string };
  return signInResponse(req, await studentApi(req, '/demo', { method: 'POST', body: JSON.stringify({ name: name ?? '', consent: true }) }));
}
