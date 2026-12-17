import { NextResponse, type NextRequest } from 'next/server';
import { relay, studentApi, studentToken } from '../../../../../../lib/student';

const UUID = /^[0-9a-f-]{36}$/i;
const ACTIONS = new Set(['rating', 'referral']);

/** The student's own rating page or referral link for a connected PG. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await params;
  if (!studentToken(req)) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
  if (!UUID.test(id) || !ACTIONS.has(action)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
  return relay(await studentApi(req, `/me/links/${id}/${action}`, { method: 'POST' }));
}
