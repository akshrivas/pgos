import { NextResponse, type NextRequest } from 'next/server';
import { SITE } from '../site';

/** httpOnly cookie with the student's session token. JavaScript on the page never sees it. */
export const STUDENT_COOKIE = 'kn_st';
/** Readable cookie with the first name only, so the header can greet without an API call. */
export const STUDENT_NAME_COOKIE = 'kn_name';
const MAX_AGE = 60 * 24 * 3600;

export const studentToken = (req: NextRequest) => req.cookies.get(STUDENT_COOKIE)?.value;

/** Calls the API's student endpoints server to server, with the token from the cookie. */
export async function studentApi(req: NextRequest, path: string, init: { method?: string; body?: string } = {}) {
  const token = studentToken(req);
  const res = await fetch(`${SITE.api}/v1/public/students${path}`, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-student-token': token } : {}) },
    body: init.body,
    cache: 'no-store',
  });
  return res;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0]?.slice(0, 24) ?? '';

/** Passes the API's answer through; on a successful sign-in stores the token in cookies instead of returning it. */
export async function signInResponse(req: NextRequest, res: Response) {
  const json = (await res.json().catch(() => null)) as { token?: string; student?: { name: string } } | null;
  if (!res.ok || !json?.token || !json.student) return NextResponse.json(json ?? { code: 'INTERNAL' }, { status: res.ok ? 502 : res.status });
  const out = NextResponse.json({ student: json.student });
  const secure = req.nextUrl.protocol === 'https:';
  out.cookies.set(STUDENT_COOKIE, json.token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: MAX_AGE });
  out.cookies.set(STUDENT_NAME_COOKIE, encodeURIComponent(firstName(json.student.name)), { secure, sameSite: 'lax', path: '/', maxAge: MAX_AGE });
  return out;
}

export function clearStudentCookies(out: NextResponse) {
  out.cookies.set(STUDENT_COOKIE, '', { path: '/', maxAge: 0 });
  out.cookies.set(STUDENT_NAME_COOKIE, '', { path: '/', maxAge: 0 });
  return out;
}

/** Relays the API response; a 401 (session ended) also clears the cookies. */
export async function relay(res: Response) {
  const out = new NextResponse(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
  return res.status === 401 ? clearStudentCookies(out) : out;
}

export const tooLarge = (body: string) => body.length > 4000;
