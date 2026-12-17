import { NextResponse, type NextRequest } from 'next/server';
import { relay, studentApi, studentToken } from '../../../../../lib/student';

const UUID = /^[0-9a-f-]{36}$/i;

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!studentToken(req)) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
  if (!UUID.test(id)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
  return relay(await studentApi(req, `/me/links/${id}`, { method: 'DELETE' }));
}
