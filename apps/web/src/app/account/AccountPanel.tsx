'use client';

import { STUDENT_EXAMS, type StudentExam, type StudentProfile } from '@pgos/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { announceStudentChange } from '../../components/StudentNav';
import { CATEGORY } from '../../lib/format';

interface MyEnquiry {
  id: string;
  kind: 'PG' | 'SERVICE';
  name: string;
  slug: string | null;
  category?: keyof typeof CATEGORY;
  status: 'NEW' | 'CONTACTED' | 'CLOSED';
  createdAt: string;
}

const EXAM_LABEL: Record<StudentExam, string> = { JEE: 'JEE', NEET: 'NEET', FOUNDATION: 'Foundation (class 8–10)', OTHER: 'Other' };
const STATUS_LABEL = { NEW: 'Sent', CONTACTED: 'Owner contacted you', CLOSED: 'Closed' } as const;

const ERRORS: Record<string, string> = {
  VALIDATION_FAILED: 'Please check your name and a 10-digit mobile number.',
};

function safeNext(raw: string | null): string | null {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && raw !== '/account' ? raw : null;
}

export function AccountPanel() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [me, setMe] = useState<StudentProfile | null>(null);
  const [enquiries, setEnquiries] = useState<MyEnquiry[]>([]);
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/student/me')
      .then(async (r) => {
        if (r.status === 401) {
          announceStudentChange();
          router.replace(`/login?next=${encodeURIComponent('/account')}`);
          return;
        }
        const profile = (await r.json()) as StudentProfile;
        setMe(profile);
        setEditing(profile.needsProfile);
        const list = await fetch('/api/student/enquiries').then((x) => (x.ok ? x.json() : []));
        setEnquiries(list);
      })
      .catch(() => setError('Could not load your account. Please refresh.'));
  }, [router]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const year = String(f.get('targetYear') ?? '');
    setState('saving');
    const res = await fetch('/api/student/me', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: String(f.get('name') ?? ''),
        phone: String(f.get('phone') ?? ''),
        exam: f.get('exam') ? String(f.get('exam')) : null,
        coaching: String(f.get('coaching') ?? ''),
        city: String(f.get('city') ?? ''),
        targetYear: year ? Number(year) : null,
      }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) {
      setState('error');
      setError(ERRORS[json?.code] ?? 'Could not save right now. Please try again.');
      return;
    }
    setMe(json);
    announceStudentChange();
    setState('saved');
    setEditing(false);
    if (next) router.replace(next);
    router.refresh();
  }

  async function logout() {
    await fetch('/api/student/logout', { method: 'POST' }).catch(() => null);
    announceStudentChange();
    router.replace('/');
    router.refresh();
  }

  if (!me) return <div className="auth-card">{error ? <div className="err">{error}</div> : <p className="soft">Loading…</p>}</div>;

  const thisYear = new Date().getFullYear();
  return (
    <div className="account">
      <div className="auth-card">
        <div className="me-head">
          {me.photoUrl ? <img className="me-photo" src={me.photoUrl} alt="" referrerPolicy="no-referrer" /> : <span className="me-photo me-initial">{me.name.charAt(0).toUpperCase()}</span>}
          <div>
            <h1>{me.needsProfile ? 'One last step' : `Hi, ${me.name.split(' ')[0]}`}</h1>
            <p className="soft">{me.email ?? 'Demo account'}</p>
          </div>
        </div>
        {!me.needsProfile ? (
          <Link className="btn btn-ghost btn-block" href="/my">
            🏠 My PG, mess and laundry →
          </Link>
        ) : null}

        {editing ? (
          <form className="form" onSubmit={save}>
            {me.needsProfile ? <p className="soft">Add your mobile number so PG owners can reach you when you ask them.</p> : null}
            <label className="field">
              <span>Name</span>
              <input name="name" required minLength={2} maxLength={80} defaultValue={me.name} autoComplete="name" />
            </label>
            <label className="field">
              <span>Mobile number</span>
              <input name="phone" required inputMode="tel" pattern="[0-9+ ]{10,15}" placeholder="10-digit mobile" defaultValue={me.phone?.replace(/^\+91/, '') ?? ''} autoComplete="tel" />
            </label>
            <div className="row">
              <label className="field">
                <span>Preparing for</span>
                <select name="exam" defaultValue={me.exam ?? ''}>
                  <option value="">Choose</option>
                  {STUDENT_EXAMS.map((x) => (
                    <option key={x} value={x}>
                      {EXAM_LABEL[x]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Exam year</span>
                <select name="targetYear" defaultValue={me.targetYear ?? ''}>
                  <option value="">Choose</option>
                  {[0, 1, 2, 3].map((d) => (
                    <option key={d} value={thisYear + d}>
                      {thisYear + d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span>Coaching (optional)</span>
              <input name="coaching" maxLength={80} placeholder="e.g. Allen, Motion, Resonance" defaultValue={me.coaching ?? ''} />
            </label>
            <label className="field">
              <span>Home city (optional)</span>
              <input name="city" maxLength={60} placeholder="Where your family lives" defaultValue={me.city ?? ''} />
            </label>
            {state === 'error' ? <div className="err">{error}</div> : null}
            <button className="btn btn-brand btn-block" type="submit" disabled={state === 'saving'}>
              {state === 'saving' ? 'Saving…' : me.needsProfile ? 'Save and continue' : 'Save'}
            </button>
            <p className="note">Your number is shared only with the PGs and services you ask.</p>
          </form>
        ) : (
          <div className="me-facts">
            {state === 'saved' ? <div className="ok">Saved.</div> : null}
            <dl>
              <dt>Mobile</dt>
              <dd>{me.phone ? me.phone.replace(/^\+91(\d{5})(\d{5})$/, '$1 $2') : '—'}</dd>
              <dt>Preparing for</dt>
              <dd>{me.exam ? `${EXAM_LABEL[me.exam]}${me.targetYear ? ` ${me.targetYear}` : ''}` : '—'}</dd>
              <dt>Coaching</dt>
              <dd>{me.coaching ?? '—'}</dd>
              <dt>Home city</dt>
              <dd>{me.city ?? '—'}</dd>
            </dl>
            <div className="row">
              <button className="btn btn-ghost" type="button" onClick={() => setEditing(true)}>
                Edit details
              </button>
              <button className="btn btn-ghost" type="button" onClick={logout}>
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>

      {!me.needsProfile ? (
        <div className="auth-card">
          <h2>My enquiries</h2>
          {enquiries.length === 0 ? (
            <p className="soft">
              Nothing yet. <Link href="/cities">Find a place to stay</Link> and tap “Ask the owner”.
            </p>
          ) : (
            <ul className="my-enquiries">
              {enquiries.map((e) => (
                <li key={e.id}>
                  <div>
                    {e.slug ? <Link href={e.kind === 'PG' ? `/pg/${e.slug}` : `/service/${e.slug}`}>{e.name}</Link> : <b>{e.name}</b>}
                    <span className="soft">
                      {e.kind === 'PG' ? 'PG' : e.category ? CATEGORY[e.category].one : 'Service'} · {new Date(e.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                  <span className={`chip chip-${e.status.toLowerCase()}`}>{STATUS_LABEL[e.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
