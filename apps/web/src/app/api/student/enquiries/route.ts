import { NextResponse, type NextRequest } from 'next/server';
import { relay, studentApi, studentToken } from '../../../../lib/student';

export async function GET(req: NextRequest) {
  if (!studentToken(req)) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
  return relay(await studentApi(req, '/me/enquiries'));
}
