'use client';

import { useState } from 'react';

/** Ask about a room: the owner sees it in their app, and WhatsApp opens with the message ready. */
export function EnquiryForm({ slug, sharings, demo = false }: { slug: string; sharings: number[]; demo?: boolean }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [wa, setWa] = useState<string | null>(null);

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
    };
    const res = await fetch(`/api/enquiry?slug=${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok) {
      setState('error');
      setError(
        json?.code === 'TOO_MANY_REQUESTS'
          ? 'You have already asked this PG a few times today. The owner will get back to you.'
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
        <div className="ok">{demo ? 'Sent (demo). In the real site the owner sees this in their app and contacts you.' : 'Sent. The owner can see your request in their app and will contact you.'}</div>
        {wa ? (
          <a className="btn btn-wa btn-block" href={wa} target="_blank" rel="noopener">
            Continue on WhatsApp
          </a>
        ) : null}
      </div>
    );
  }
  return (
    <form className="form" onSubmit={submit}>
      <input name="name" required minLength={2} maxLength={80} placeholder="Your name" autoComplete="name" />
      <input name="phone" required inputMode="tel" placeholder="Mobile number" autoComplete="tel" pattern="[0-9+ ]{10,15}" />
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
      <textarea name="message" maxLength={500} placeholder="Anything else? (optional)" />
      {state === 'error' ? <div className="err">{error}</div> : null}
      <button className="btn btn-brand btn-block" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Ask the owner'}
      </button>
      <p className="note">Your number goes only to this PG&apos;s owner.</p>
    </form>
  );
}
