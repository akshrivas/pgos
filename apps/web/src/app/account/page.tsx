import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountPanel } from './AccountPanel';

export const metadata: Metadata = { title: 'My account', robots: { index: false } };

export default function AccountPage() {
  return (
    <main className="wrap narrow">
      <Suspense>
        <AccountPanel />
      </Suspense>
    </main>
  );
}
