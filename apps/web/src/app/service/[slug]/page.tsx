import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EnquiryForm } from '../../../components/EnquiryForm';
import { getPartner, NotFound } from '../../../lib/api';
import { CATEGORY, citySlug, priceLabel } from '../../../lib/format';
import { safeWhatsApp, SITE } from '../../../site';

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  try {
    return await getPartner(slug);
  } catch (e) {
    if (e instanceof NotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  const where = [p.locality, p.city].filter(Boolean).join(', ');
  const price = priceLabel(p.priceFromPaise, p.priceUnit);
  return {
    title: `${p.businessName}, ${where}`,
    description: `${CATEGORY[p.category].one} in ${where}${price ? ` from ${price}` : ''}. ${p.headline}`.trim(),
    alternates: { canonical: `/service/${p.slug}` },
    openGraph: { title: `${p.businessName} · ${where}`, images: p.photos.slice(0, 1) },
  };
}

export default async function ServicePage({ params }: Props) {
  const p = await load((await params).slug);
  const wa = safeWhatsApp(p.whatsappUrl);
  const where = [p.locality, p.city].filter(Boolean).join(', ');
  const price = priceLabel(p.priceFromPaise, p.priceUnit);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': p.category === 'MESS' || p.category === 'TIFFIN' ? 'FoodEstablishment' : 'LocalBusiness',
    name: p.businessName,
    address: { '@type': 'PostalAddress', addressLocality: p.city, addressCountry: 'IN' },
    image: p.photos,
    description: p.description || p.headline,
  };
  return (
    <main className="wrap detail-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="crumbs">
        <Link href="/">Home</Link> / <Link href={`/${citySlug(p.city)}/services?category=${p.category}`}>{CATEGORY[p.category].plural} in {p.city}</Link> / {p.businessName}
      </div>

      {p.photos.length ? (
        <div className={`gallery${p.photos.length === 1 ? ' single' : ''}`}>
          <img src={p.photos[0]} alt={`${p.businessName} photo 1`} />
          {p.photos.length > 1 ? (
            <div className="side">
              {p.photos.slice(1, 3).map((src, i) => (
                <img key={src} src={src} alt={`${p.businessName} photo ${i + 2}`} loading="lazy" />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="gallery-empty" aria-hidden>
          {CATEGORY[p.category].icon}
        </div>
      )}

      <div className="detail">
        <div>
          <h1>{p.businessName}</h1>
          <p className="sub">
            {CATEGORY[p.category].one} · {where}
          </p>
          <div className="chips" style={{ marginTop: 12 }}>
            {p.verified ? <span className="chip chip-verified">Verified by {SITE.brand}</span> : null}
            {p.available ? <span className="chip chip-live">Taking new students</span> : <span className="chip chip-full">Full right now, ask about the next opening</span>}
          </div>
          {p.headline ? <p style={{ marginTop: 14, fontSize: 17 }}>{p.headline}</p> : null}

          {p.offerings.length ? (
            <div className="block">
              <h2>What they offer</h2>
              <ul className="offer">
                {p.offerings.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {p.description ? (
            <div className="block">
              <h2>About</h2>
              <p>{p.description}</p>
            </div>
          ) : null}

          {p.timings || p.mapUrl ? (
            <div className="block">
              <h2>Timings and location</h2>
              {p.timings ? <p>🕒 {p.timings}</p> : null}
              {p.locality ? <p style={{ marginTop: 6 }}>📍 {where}</p> : null}
              {p.mapUrl ? (
                <a className="btn btn-ghost" style={{ marginTop: 12 }} href={p.mapUrl} target="_blank" rel="noopener">
                  Open in Google Maps
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        <aside className="side-card" id="ask">
          {price ? (
            <div className="from">
              {price.split(' / ')[0]} <small>/ {price.split(' / ')[1]} onwards</small>
            </div>
          ) : null}
          <a className="btn btn-wa btn-block" style={{ marginTop: 12 }} href={wa} target="_blank" rel="noopener">
            WhatsApp {p.contactName.split(' ')[0]}
          </a>
          <EnquiryForm slug={p.slug} kind="partner" demo={SITE.demo} />
          <p className="note" style={{ marginTop: 10 }}>
            Pay the business directly. {SITE.brand} never asks you for money.
          </p>
        </aside>
      </div>

      <div className="mobile-cta">
        <a className="btn btn-wa" href={wa} target="_blank" rel="noopener">
          WhatsApp
        </a>
        <a className="btn btn-brand" href="#ask">
          Send enquiry
        </a>
      </div>
    </main>
  );
}
