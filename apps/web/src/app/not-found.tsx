import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="wrap" style={{ padding: '64px 16px', textAlign: 'center' }}>
      <h1>This PG is not listed right now</h1>
      <p style={{ color: 'var(--muted)', marginTop: 8 }}>It may have been taken off the site by the owner.</p>
      <Link className="btn btn-brand" href="/" style={{ marginTop: 20 }}>
        Search other PGs
      </Link>
    </main>
  );
}
