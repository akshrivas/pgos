import type { Metadata } from 'next';
import { MyPanel } from './MyPanel';

export const metadata: Metadata = { title: 'My Stay', robots: { index: false } };

export default function MyPage() {
  return (
    <main className="wrap narrow">
      <MyPanel />
    </main>
  );
}
