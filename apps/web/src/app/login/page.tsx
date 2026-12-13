import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginPanel } from './LoginPanel';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="wrap narrow">
      <Suspense>
        <LoginPanel />
      </Suspense>
    </main>
  );
}
