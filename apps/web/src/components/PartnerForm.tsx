'use client';

import { DEFAULT_PRICE_UNIT, PARTNER_CATEGORIES, PRICE_UNITS, type PartnerCategory } from '@pgos/shared';
import { useState } from 'react';
import { CATEGORY, PRICE_UNIT } from '../lib/format';

/** Mess, tiffin, laundry, library, transport: apply to be listed. The team reviews before it goes live. */
export function PartnerForm({ cities, ownerApp }: { cities: string[]; ownerApp: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [category, setCategory] = useState<PartnerCategory>('MESS');
  const [unit, setUnit] = useState(DEFAULT_PRICE_UNIT.MESS);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const price = String(f.get('price') ?? '').replace(/[^\d]/g, '');
    setState('sending');
    const body = {
      businessName: String(f.get('businessName') ?? ''),
      contactName: String(f.get('contactName') ?? ''),
      phone: String(f.get('phone') ?? ''),
      category,
      city: String(f.get('city') ?? ''),
      locality: String(f.get('locality') ?? ''),
      description: String(f.get('description') ?? ''),
      priceFromPaise: price ? Number(price) * 100 : null,
      priceUnit: unit,
      consent: f.get('consent') === 'on',
    };
    const res = await fetch('/api/partner-apply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok) {
      setState('error');
      setError(
        json?.code === 'TOO_MANY_REQUESTS'
          ? 'This number has sent a few applications today. We will call you soon.'
          : json?.code === 'VALIDATION_FAILED'
            ? 'Please check the business name, your name and a 10-digit mobile number.'
            : 'Could not send right now. Please try again in a minute.',
      );
      return;
    }
    setState('sent');
  }

  if (state === 'sent') {
    return (
      <div className="form">
        <div className="ok">
          <b>Thank you! Application received.</b>
          <br />
          Our team will call you to check the details, usually within 2 days. Once approved, your business shows up for students, and you can update
          prices and timings yourself: open the app at{' '}
          <a href={ownerApp} style={{ textDecoration: 'underline' }}>
            {ownerApp.replace(/^https?:\/\//, '')}
          </a>{' '}
          and log in with the same mobile number.
        </div>
      </div>
    );
  }
  return (
    <form className="form" onSubmit={submit}>
      <fieldset className="cats">
        <legend>What do you offer?</legend>
        {PARTNER_CATEGORIES.map((c) => (
          <label key={c} className={`cat${category === c ? ' on' : ''}`}>
            <input
              type="radio"
              name="category"
              value={c}
              checked={category === c}
              onChange={() => {
                setCategory(c);
                setUnit(DEFAULT_PRICE_UNIT[c]);
              }}
            />
            <span aria-hidden>{CATEGORY[c].icon}</span> {CATEGORY[c].one}
          </label>
        ))}
      </fieldset>
      <input name="businessName" required minLength={2} maxLength={80} placeholder="Business name (e.g. Maa Annapurna Mess)" />
      <div className="row">
        <input name="contactName" required minLength={2} maxLength={80} placeholder="Your name" autoComplete="name" />
        <input name="phone" required inputMode="tel" placeholder="Mobile number" autoComplete="tel" pattern="[0-9+ ]{10,15}" />
      </div>
      <div className="row">
        <input name="city" required list="cities" defaultValue={cities.length === 1 ? cities[0] : ''} placeholder="City" />
        <input name="locality" maxLength={80} placeholder="Area (e.g. Indra Vihar)" />
      </div>
      <datalist id="cities">
        {cities.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="row">
        <input name="price" inputMode="numeric" placeholder="Starting price ₹ (optional)" />
        <select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} aria-label="Price per">
          {PRICE_UNITS.map((u) => (
            <option key={u} value={u}>
              per {PRICE_UNIT[u]}
            </option>
          ))}
        </select>
      </div>
      <textarea name="description" maxLength={2000} placeholder="Tell students about it: menu, timings, delivery area, facilities…" />
      <label className="consent">
        <input type="checkbox" name="consent" required /> I agree to be listed and to be contacted by the team and by students.
      </label>
      {state === 'error' ? <div className="err">{error}</div> : null}
      <button className="btn btn-brand btn-block" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Apply to be listed'}
      </button>
      <p className="note">Free to list. Our team checks every business before it goes live.</p>
    </form>
  );
}
