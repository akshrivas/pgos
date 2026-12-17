'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { announceStudentChange, readStudentName } from '../../../components/StudentNav';

export function ConnectButton({ token }: { token: string }) {
  const router = useRouter();
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [error, setError] = useState('');
  useEffect(() => setName(readStudentName()), []);

  const here = `/connect/${token}`;
  async function connect() {
    setState('busy');
    const res = await fetch('/api/student/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }).catch(() => null);
    if (res?.ok) {
      router.replace('/my');
      return;
    }
    if (res?.status === 401) {
      announceStudentChange();
      router.replace(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    const json = res ? await res.json().catch(() => null) : null;
    setState('error');
    setError(json?.code === 'STUDENT_LINK_INVALID' ? 'This link was already used or has expired. Ask for a new one.' : 'Could not connect right now. Please try again.');
  }

  if (name === undefined) return <p className="soft">…</p>;
  if (!name) {
    return (
      <>
        <Link className="btn btn-brand btn-block" href={`/login?next=${encodeURIComponent(here)}`}>
          Sign in to connect
        </Link>
        <p className="note">Free. Sign in with Google, it takes a few seconds.</p>
      </>
    );
  }
  return (
    <>
      {state === 'error' ? <div className="err">{error}</div> : null}
      <button className="btn btn-brand btn-block" type="button" onClick={connect} disabled={state === 'busy'}>
        {state === 'busy' ? 'Connecting…' : `Connect to my account (${name})`}
      </button>
    </>
  );
}
