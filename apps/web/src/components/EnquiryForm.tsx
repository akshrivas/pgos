'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { readReferrer } from '../lib/referral';
import { useEffect, useState } from 'react';
import { readStudentName } from './StudentNav';

/**
 * Ask a PG owner or a service partner. The owner/partner sees it in their app, and WhatsApp opens
 * with the message ready. The student must agree to share their number (consent is recorded).
 */
export function EnquiryForm({ slug, kind = 'pg', sharings = [], demo = false }: { slug: string; kind?: 'pg' | 'partner'; sharings?: number[]; demo?: boolean }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [wa, setWa] = useState<string | null>(null);
  const who = kind === 'pg' ? 'owner' : 'business';
  const path = usePathname();
  // Signed-in students get their name and number filled in; the enquiry is linked to their account.
  const [me, setMe] = useState<{ name: string; phone: string | null } | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [referrer, setReferrer] = useState<string | null>(null);
  useEffect(() => {
    if (kind === 'pg') setReferrer(readReferrer(slug));
  }, [kind, slug]);
  useEffect(() => {
    if (!readStudentName()) {
      setSignedIn(false);
      return;
    }
    fetch('/api/student/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((p: { name: string; phone: string | null } | null) => {
        setMe(p);
        setSignedIn(!!p);
      })
      .catch(() => setSignedIn(false));
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState('sending');
    const body = {
      name: String(f.get('name') ?? ''),
      phone: String(f.get('phone') ?? ''),
      sharing: f.get('sharing') ? Number(f.get('sharing')) : undefined,
      moveIn: f.get('moveIn') ? String(f.get('moveIn')) : undefined,
      message: String(f.get('message') ?? '').trim() || undefined,
      consent: f.get('consent') === 'on',
    };
    const res = await fetch(`/api/enquiry?slug=${encodeURIComponent(slug)}&kind=${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok) {
      setState('error');
      setError(
        json?.code === 'TOO_MANY_REQUESTS'
          ? `You have already asked a few times today. The ${who} will get back to you.`
          : json?.code === 'VALIDATION_FAILED'
            ? 'Please check your name and a 10-digit mobile number.'
            : 'Could not send right now. Please try WhatsApp instead.',
      );
      return;
    }
    setState('sent');
    // Demo: never open a chat with a sample number; offer the share sheet instead.
    const url = demo ? `https://wa.me/?text=${encodeURIComponent('[Demo] ' + (new URL(json.whatsappUrl).searchParams.get('text') ?? ''))}` : json.whatsappUrl;
    setWa(url);
    if (!demo) window.open(url, '_blank', 'noopener');
  }

  if (state === 'sent') {
    return (
      <div className="form">
        <div className="ok">{demo ? `Sent (demo). In the real site the ${who} sees this in their app and contacts you.` : `Sent. The ${who} can see your request in their app and will contact you.`}</div>
        {signedIn ? (
          <Link className="note" href="/account">
            See all your enquiries
          </Link>
        ) : null}
        {wa ? (
          <a className="btn btn-wa btn-block" href={wa} target="_blank" rel="noopener">
            Continue on WhatsApp
          </a>
        ) : null}
      </div>
    );
  }
  return (
    <form className="form" onSubmit={submit} key={me ? 'me' : 'anon'}>
      {referrer ? <div className="ref-note">{referrer} invited you here. Send your request below so the PG knows.</div> : null}
      {signedIn === false ? (
        <Link className="signin-hint" href={`/login?next=${encodeURIComponent(path)}`}>
          <b>Sign in with Google</b> to fill this in and track your enquiries
        </Link>
      ) : null}
      <input name="name" required minLength={2} maxLength={80} placeholder="Your name" autoComplete="name" defaultValue={me?.name ?? ''} />
      <input name="phone" required inputMode="tel" placeholder="Mobile number" autoComplete="tel" pattern="[0-9+ ]{10,15}" defaultValue={me?.phone?.replace(/^\+91/, '') ?? ''} />
      {kind === 'pg' ? (
        <div className="row">
          <select name="sharing" defaultValue="" aria-label="Room type">
            <option value="">Room type</option>
            {sharings.map((s) => (
              <option key={s} value={s}>
                {s === 1 ? 'Single' : `${s} sharing`}
              </option>
            ))}
          </select>
          <input name="moveIn" type="date" aria-label="Move-in date" />
        </div>
      ) : null}
      <textarea name="message" maxLength={500} placeholder="Anything else? (optional)" />
      <label className="consent">
        <input type="checkbox" name="consent" required /> Share my name and number with this {kind === 'pg' ? 'PG' : 'business'} so they can contact me.
      </label>
      {state === 'error' ? <div className="err">{error}</div> : null}
      <button className="btn btn-brand btn-block" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : kind === 'pg' ? 'Ask the owner' : 'Send enquiry'}
      </button>
      <p className="note">Your number goes only to this {kind === 'pg' ? "PG's owner" : 'business'}.</p>
    </form>
  );
}
