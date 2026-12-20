import type { Metadata } from 'next';
import { SavedPanel } from './SavedPanel';

export const metadata: Metadata = { title: 'Saved PGs', robots: { index: false } };

export default function SavedPage() {
  return (
    <main className="wrap page-pad">
      <div className="results-head">
        <h1>Saved PGs</h1>
      </div>
      <SavedPanel />
    </main>
  );
}
