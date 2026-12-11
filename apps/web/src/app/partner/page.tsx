import type { Metadata } from 'next';
import { PartnerForm } from '../../components/PartnerForm';
import { getCities } from '../../lib/api';
import { SITE } from '../../site';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'List your business for students',
  description: `PG owners, mess, tiffin, laundry, libraries and transport: reach students on ${SITE.brand}. Free to list.`,
  alternates: { canonical: '/partner' },
};

export default async function PartnerPage() {
  const cities = (await getCities().catch(() => [])).map((c) => c.city);
  return (
    <main className="wrap">
      <div className="results-head">
        <h1>Grow with {SITE.brand}</h1>
        <p>Students and parents look for everything here: a bed, food, laundry, a place to study. Be the one they find.</p>
      </div>
      <div className="detail" style={{ marginTop: 8 }}>
        <div>
          <div className="block" style={{ marginTop: 0 }}>
            <h2>🏠 Run a PG or hostel?</h2>
            <p>Use the free PG Manager app for rent, receipts, dues and parents. Your free beds show here live, so students only call when a bed is really free.</p>
            <a className="btn btn-brand" style={{ marginTop: 14 }} href={SITE.ownerApp}>
              Start with the PG Manager app
            </a>
          </div>
          <div className="block">
            <h2>🍛 Mess, tiffin, laundry, library or transport?</h2>
            <p>Fill in the form. Our team calls you, checks the details, and your business goes live for students in your city. Then you update prices, timings and &ldquo;taking new students&rdquo; yourself from the app.</p>
            <ol className="steps">
              <li>Apply here (2 minutes)</li>
              <li>We call and check</li>
              <li>Students find you and send enquiries</li>
            </ol>
          </div>
        </div>
        <aside className="side-card" id="apply">
          <h2 style={{ fontSize: 20 }}>List your service</h2>
          <PartnerForm cities={cities.length ? cities : ['Kota']} ownerApp={SITE.ownerApp} />
        </aside>
      </div>
    </main>
  );
}
