import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '../../../site';
import { ConnectButton } from './ConnectButton';

type Props = { params: Promise<{ token: string }> };
interface Preview {
  kind: 'PG' | 'MESS' | 'LAUNDRY';
  business: string;
  firstName: string;
}

export const metadata: Metadata = { title: 'Connect your account', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const WHAT: Record<Preview['kind'], { icon: string; see: string }> = {
  PG: { icon: '🏠', see: 'your room and bed, rent due, receipts and deposit' },
  MESS: { icon: '🍛', see: 'your meal plan, bill, today’s menu and receipts' },
  LAUNDRY: { icon: '🧺', see: 'your orders, kg left this month, bill and receipts' },
};

async function load(token: string): Promise<Preview | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const res = await fetch(`${SITE.api}/v1/public/student-links/${token}`, { cache: 'no-store' }).catch(() => null);
  return res?.ok ? ((await res.json()) as Preview) : null;
}

/** Private link sent on WhatsApp by the PG owner, mess or laundry: connects it to the student's account. */
export default async function ConnectPage({ params }: Props) {
  const { token } = await params;
  const p = await load(token);
  if (!p) {
    return (
      <main className="wrap narrow">
        <div className="auth-card">
          <h1>This link does not work any more</h1>
          <p className="soft">Links work once and for 7 days. Ask your PG owner or service to send a new one on WhatsApp.</p>
          <Link className="btn btn-ghost" href="/my">
            Open My {SITE.brand.split(' ')[0]}
          </Link>
        </div>
      </main>
    );
  }
  const w = WHAT[p.kind];
  return (
    <main className="wrap narrow">
      <div className="auth-card connect-card">
        <div className="connect-icon" aria-hidden>
          {w.icon}
        </div>
        <p className="eyebrow">Private link for {p.firstName}</p>
        <h1>Connect {p.business}</h1>
        <p className="soft">After this you can see {w.see} — any time, on your phone.</p>
        <ConnectButton token={token} />
        <p className="note">Not {p.firstName}? Please don’t use this link. It is only for the person it was sent to.</p>
      </div>
    </main>
  );
}
