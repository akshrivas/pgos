'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { announceStudentChange } from '../../components/StudentNav';
import { SITE } from '../../site';

interface Options {
  google: boolean;
  googleClientId: string | null;
  demo: boolean;
}

interface GoogleId {
  initialize(cfg: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; context?: string }): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

/** Only same-site paths, so a crafted link cannot send the student elsewhere after sign-in. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/account';
}

const ERRORS: Record<string, string> = {
  GOOGLE_TOKEN_INVALID: 'Google sign-in did not go through. Please try again.',
  STUDENT_LOGIN_UNAVAILABLE: 'Sign-in is not available right now.',
};

export function LoginPanel() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [opts, setOpts] = useState<Options | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const button = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/student/options')
      .then((r) => r.json())
      .then(setOpts)
      .catch(() => setOpts({ google: false, googleClientId: null, demo: false }));
  }, []);

  const finish = useCallback(
    async (res: Response | null) => {
      const json = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) {
        setBusy(false);
        setError(ERRORS[json?.code] ?? 'Could not sign in right now. Please try again.');
        return;
      }
      announceStudentChange();
      // First time: ask for the phone number before anything else.
      router.replace(json.student.needsProfile ? `/account?next=${encodeURIComponent(next)}` : next);
      router.refresh();
    },
    [next, router],
  );

  useEffect(() => {
    if (!scriptReady || !opts?.googleClientId || !button.current || !window.google) return;
    window.google.accounts.id.initialize({
      client_id: opts.googleClientId,
      context: 'signin',
      callback: async ({ credential }) => {
        setBusy(true);
        setError('');
        await finish(await fetch('/api/student/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential }) }).catch(() => null));
      },
    });
    window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 300 });
  }, [scriptReady, opts, finish]);

  async function demo(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') ?? '');
    setBusy(true);
    setError('');
    await finish(await fetch('/api/student/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) }).catch(() => null));
  }

  return (
    <div className="auth-card">
      {opts?.googleClientId ? <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setScriptReady(true)} /> : null}
      <span className="kicker">Students and parents</span>
      <h1>Sign in to {SITE.brand}</h1>
      <p className="soft">Ask PGs in one tap, keep track of every enquiry, and get help faster. Free, and your number goes only to the places you ask.</p>

      {!opts ? <p className="soft">Loading…</p> : null}
      {opts?.google ? <div className="gbtn" ref={button} aria-busy={busy} /> : null}
      {opts && !opts.google && !opts.demo ? <div className="err">Sign-in is not available yet. You can still ask any PG without an account.</div> : null}

      {opts?.demo ? (
        <form className="form demo-login" onSubmit={demo}>
          <p className="note">Demo site: sign in with just a name.</p>
          <input name="name" required minLength={2} maxLength={80} placeholder="Your name" autoComplete="name" />
          <button className="btn btn-brand btn-block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Continue as a demo student'}
          </button>
        </form>
      ) : null}

      {error ? <div className="err">{error}</div> : null}
      <p className="note">
        By continuing you agree to the <a href={`${SITE.api}/terms`}>Terms</a> and <a href={`${SITE.api}/privacy`}>Privacy Policy</a>. We get your name, email and
        photo from Google. We never post anything.
      </p>
      <p className="note">
        <Link href="/cities">Just browsing? See places in every city</Link>
      </p>
    </div>
  );
}
