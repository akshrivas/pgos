'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { announceStudentChange } from '../../components/StudentNav';
import { rupees } from '../../lib/format';
import { SITE, safeWhatsApp } from '../../site';

interface Payment {
  date: string;
  amountPaise: number;
  method: string;
  receiptNo: string | null;
  receiptUrl?: string | null;
}
interface PgCard {
  linkId: string;
  tenantName: string;
  property?: { name: string; address: string; slug: string | null; whatsapp: string | null };
  stay: null | { status: 'ACTIVE' | 'NOTICE' | 'CLOSED' | string; checkInDate: string; expectedCheckoutDate: string | null; checkOutDate: string | null; room: string | null; bed: string | null; rentPaise: number | null };
  money?: { duesPaise: number; overduePaise: number; creditPaise: number; oldestDueDate: string | null; depositHeldPaise: number };
  payUrl?: string | null;
  payments?: Payment[];
  rating?: { submitted: boolean } | null;
  referral?: { rewardPaise: number; reward: string } | null;
}
interface Business {
  name: string;
  slug: string;
  phone: string | null;
  upiId: string | null;
}
interface MessCard {
  linkId: string;
  business: Business;
  member: { plan: { name: string; kind: 'MONTHLY' | 'PACK'; meals: string[] }; pricePaise: number; startDate: string; endDate: string | null; balancePaise: number; mealsLeft: number | null; leaveToday: string[]; leaveTomorrow: string[] };
  menuToday: { meal: string; text: string }[];
  payments: Payment[];
  payUrl: string | null;
}
interface LaundryCard {
  linkId: string;
  business: Business;
  customer: { plan: { name: string; quotaGrams: number } | null; quotaLeftGrams: number | null; periodEnd: string | null; balancePaise: number };
  orders: { orderNo: string; status: 'RECEIVED' | 'READY' | 'DELIVERED'; pieces: number; grams: number | null; totalPaise: number; receivedOn: string; readyBy: string | null; late: boolean }[];
  payments: Payment[];
  payUrl: string | null;
}
interface Portal {
  pg: PgCard[];
  mess: MessCard[];
  laundry: LaundryCard[];
}

const day = (d: string | null) => (d ? new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '—');
const kg = (g: number) => `${(g / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })} kg`;
const MEAL = { BREAKFAST: 'Breakfast', LUNCH: 'Lunch', DINNER: 'Dinner' } as Record<string, string>;
const ORDER = { RECEIVED: 'Washing', READY: 'Ready to collect', DELIVERED: 'Delivered' } as const;
const wa = (phone: string | null, text: string) => (phone ? safeWhatsApp(`https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`) : null);

function PayBox({ due, payUrl, upiId, label }: { due: number; payUrl: string | null | undefined; upiId?: string | null; label: string }) {
  if (due <= 0) return <div className="due-box due-clear">✓ Nothing due</div>;
  return (
    <div className="due-box">
      <div>
        <span className="soft">{label}</span>
        <b>{rupees(due)}</b>
      </div>
      {payUrl ? (
        <a className="btn btn-brand" href={payUrl}>
          Pay by UPI
        </a>
      ) : null}
      {payUrl ? <p className="note">Opens GPay / PhonePe / Paytm on your phone{upiId ? ` (UPI ${upiId})` : ''}. Your receipt appears here once they record it.</p> : <p className="note">Pay at the counter or ask for their UPI.</p>}
    </div>
  );
}

function Receipts({ payments }: { payments: Payment[] }) {
  if (payments.length === 0) return null;
  return (
    <details className="my-receipts">
      <summary>Receipts ({payments.length})</summary>
      <ul>
        {payments.map((p, i) => (
          <li key={i}>
            <span>
              {day(p.date)} · {p.method}
              {p.receiptNo ? ` · ${p.receiptNo}` : ''}
            </span>
            {p.receiptUrl ? (
              <a href={p.receiptUrl} target="_blank" rel="noreferrer">
                {rupees(p.amountPaise)} ↗
              </a>
            ) : (
              <b>{rupees(p.amountPaise)}</b>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function MyPanel() {
  const router = useRouter();
  const [data, setData] = useState<Portal | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [share, setShare] = useState<{ url: string; reward: string; shareUrl: string } | null>(null);

  const load = useCallback(() => {
    fetch('/api/student/portal')
      .then(async (r) => {
        if (r.status === 401) {
          announceStudentChange();
          router.replace(`/login?next=${encodeURIComponent('/my')}`);
          return;
        }
        if (!r.ok) throw new Error();
        setData((await r.json()) as Portal);
      })
      .catch(() => setError('Could not load. Please refresh.'));
  }, [router]);
  useEffect(load, [load]);

  async function act(linkId: string, action: 'rating' | 'referral') {
    setBusy(`${linkId}:${action}`);
    const r = await fetch(`/api/student/links/${linkId}/${action}`, { method: 'POST' }).catch(() => null);
    const json = r ? await r.json().catch(() => null) : null;
    setBusy('');
    if (!r?.ok) {
      setError(json?.code === 'RATING_TOO_SOON' ? 'You can rate after 30 days of stay.' : json?.code === 'REFERRAL_OFF' ? 'This PG is not giving referral rewards right now.' : 'Could not do that right now.');
      return;
    }
    if (action === 'rating') window.location.href = json.url;
    else setShare(json);
  }

  async function leave(linkId: string, name: string) {
    if (!window.confirm(`Remove ${name} from your account? They can send you a new link later.`)) return;
    await fetch(`/api/student/links/${linkId}`, { method: 'DELETE' }).catch(() => null);
    load();
  }

  if (!data) return <div className="auth-card">{error ? <div className="err">{error}</div> : <p className="soft">Loading…</p>}</div>;
  const empty = data.pg.length + data.mess.length + data.laundry.length === 0;

  return (
    <div className="my">
      <div className="my-head">
        <h1>My {SITE.brand.split(' ')[0]}</h1>
        <Link className="link" href="/account">
          Profile & enquiries →
        </Link>
      </div>
      {error ? <div className="err">{error}</div> : null}

      {empty ? (
        <div className="auth-card">
          <h2>Nothing connected yet</h2>
          <p className="soft">Ask your PG owner, mess or laundry to tap “Send app link” for you. Open that WhatsApp link and your rent, bills and receipts show up here.</p>
          <Link className="btn btn-ghost" href="/cities">
            Find a place to stay
          </Link>
        </div>
      ) : null}

      {data.pg.map((p) => (
        <section className="my-card" key={p.linkId}>
          <div className="my-card-head">
            <span className="my-ico" aria-hidden>
              🏠
            </span>
            <div>
              <h2>{p.property?.slug ? <Link href={`/pg/${p.property.slug}`}>{p.property.name}</Link> : (p.property?.name ?? 'Your PG')}</h2>
              <p className="soft">{p.property?.address}</p>
            </div>
          </div>
          {p.stay ? (
            <>
              <div className="my-facts">
                <div>
                  <span>Room</span>
                  <b>
                    {p.stay.room ?? '—'}
                    {p.stay.bed ? ` · Bed ${p.stay.bed}` : ''}
                  </b>
                </div>
                <div>
                  <span>Rent</span>
                  <b>{p.stay.rentPaise !== null ? `${rupees(p.stay.rentPaise)}/mo` : '—'}</b>
                </div>
                <div>
                  <span>Deposit held</span>
                  <b>{rupees(p.money?.depositHeldPaise ?? 0)}</b>
                </div>
                <div>
                  <span>{p.stay.status === 'CLOSED' ? 'Left on' : p.stay.status === 'NOTICE' ? 'Leaving on' : 'Since'}</span>
                  <b>{day(p.stay.status === 'CLOSED' ? p.stay.checkOutDate : p.stay.status === 'NOTICE' ? p.stay.expectedCheckoutDate : p.stay.checkInDate)}</b>
                </div>
              </div>
              <PayBox due={p.money?.duesPaise ?? 0} payUrl={p.payUrl} label={p.money?.oldestDueDate ? `Due since ${day(p.money.oldestDueDate)}` : 'Rent due'} />
              {p.money && p.money.creditPaise > 0 ? <p className="ok">Advance paid: {rupees(p.money.creditPaise)}</p> : null}
              <Receipts payments={p.payments ?? []} />
              <div className="my-actions">
                {p.referral ? (
                  <button className="btn btn-accent" type="button" disabled={busy === `${p.linkId}:referral`} onClick={() => act(p.linkId, 'referral')}>
                    🎁 Invite a friend, get {p.referral.reward} off
                  </button>
                ) : null}
                {p.rating ? (
                  <button className="btn btn-ghost" type="button" disabled={busy === `${p.linkId}:rating`} onClick={() => act(p.linkId, 'rating')}>
                    ⭐ {p.rating.submitted ? 'Change my rating' : 'Rate this PG'}
                  </button>
                ) : null}
                {wa(p.property?.whatsapp ?? null, `Hi, I am ${p.tenantName} (room ${p.stay.room ?? ''}).`) ? (
                  <a className="btn btn-wa" href={wa(p.property?.whatsapp ?? null, `Hi, I am ${p.tenantName} (room ${p.stay.room ?? ''}).`)!}>
                    WhatsApp owner
                  </a>
                ) : null}
              </div>
              {share && p.referral ? (
                <div className="share-box">
                  <p>
                    Send this link to a friend. When they join, you get <b>{share.reward}</b> off your rent.
                  </p>
                  <input readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} />
                  <a className="btn btn-wa btn-block" href={share.shareUrl}>
                    Share on WhatsApp
                  </a>
                </div>
              ) : null}
            </>
          ) : (
            <p className="soft">Your stay has not started yet.</p>
          )}
          <button className="link-quiet" type="button" onClick={() => leave(p.linkId, p.property?.name ?? 'this PG')}>
            Not me? Remove
          </button>
        </section>
      ))}

      {data.mess.map((m) => (
        <section className="my-card" key={m.linkId}>
          <div className="my-card-head">
            <span className="my-ico" aria-hidden>
              🍛
            </span>
            <div>
              <h2>
                <Link href={`/service/${m.business.slug}`}>{m.business.name}</Link>
              </h2>
              <p className="soft">
                {m.member.plan.name} · {m.member.plan.kind === 'PACK' ? `${m.member.mealsLeft ?? 0} meals left` : `${rupees(m.member.pricePaise)}/mo`}
              </p>
            </div>
          </div>
          {m.menuToday.length ? (
            <div className="menu-today">
              <span className="soft">Today’s menu</span>
              {m.menuToday.map((x) => (
                <p key={x.meal}>
                  <b>{MEAL[x.meal] ?? x.meal}:</b> {x.text}
                </p>
              ))}
            </div>
          ) : null}
          {m.member.leaveToday.length || m.member.leaveTomorrow.length ? (
            <p className="soft">
              On leave: {m.member.leaveToday.length ? `today (${m.member.leaveToday.map((x) => MEAL[x] ?? x).join(', ')})` : ''}
              {m.member.leaveToday.length && m.member.leaveTomorrow.length ? ', ' : ''}
              {m.member.leaveTomorrow.length ? `tomorrow (${m.member.leaveTomorrow.map((x) => MEAL[x] ?? x).join(', ')})` : ''}
            </p>
          ) : null}
          <PayBox due={m.member.balancePaise} payUrl={m.payUrl} upiId={m.business.upiId} label="Mess bill due" />
          <Receipts payments={m.payments} />
          <div className="my-actions">
            {wa(m.business.phone, 'Hi, I am your mess member.') ? (
              <a className="btn btn-wa" href={wa(m.business.phone, 'Hi, I am your mess member. ')!}>
                WhatsApp mess
              </a>
            ) : null}
          </div>
          <button className="link-quiet" type="button" onClick={() => leave(m.linkId, m.business.name)}>
            Not me? Remove
          </button>
        </section>
      ))}

      {data.laundry.map((l) => (
        <section className="my-card" key={l.linkId}>
          <div className="my-card-head">
            <span className="my-ico" aria-hidden>
              🧺
            </span>
            <div>
              <h2>
                <Link href={`/service/${l.business.slug}`}>{l.business.name}</Link>
              </h2>
              <p className="soft">{l.customer.plan ? `${l.customer.plan.name} · ${kg(l.customer.quotaLeftGrams ?? 0)} left till ${day(l.customer.periodEnd)}` : 'Pay per order'}</p>
            </div>
          </div>
          {l.orders.length ? (
            <ul className="my-orders">
              {l.orders.map((o) => (
                <li key={o.orderNo}>
                  <span>
                    <b>#{o.orderNo}</b> · {o.pieces} pcs{o.grams ? ` · ${kg(o.grams)}` : ''} · {day(o.receivedOn)}
                  </span>
                  <span className={`chip ${o.status === 'READY' ? 'chip-live' : ''}`}>{o.status === 'RECEIVED' && o.readyBy ? `Ready by ${day(o.readyBy)}` : ORDER[o.status]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="soft">No orders yet.</p>
          )}
          <PayBox due={l.customer.balancePaise} payUrl={l.payUrl} upiId={l.business.upiId} label="Laundry bill due" />
          <Receipts payments={l.payments} />
          <div className="my-actions">
            {wa(l.business.phone, '') ? (
              <a className="btn btn-wa" href={wa(l.business.phone, 'Hi, please pick up my clothes today.')!}>
                Ask for pickup on WhatsApp
              </a>
            ) : null}
          </div>
          <button className="link-quiet" type="button" onClick={() => leave(l.linkId, l.business.name)}>
            Not me? Remove
          </button>
        </section>
      ))}
    </div>
  );
}
