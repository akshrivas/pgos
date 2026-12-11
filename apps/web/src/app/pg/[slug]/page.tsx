import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EnquiryForm } from '../../../components/EnquiryForm';
import { getListing, NotFound, type ListingDetail } from '../../../lib/api';
import { AMENITY_LABEL, citySlug, FOOD_LABEL, GENDER_LABEL, rupees, SHARING_LABEL } from '../../../lib/format';
import { safeWhatsApp, SITE } from '../../../site';

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string): Promise<ListingDetail> {
  try {
    return await getListing(slug);
  } catch (e) {
    if (e instanceof NotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const l = await load((await params).slug);
  const where = [l.locality, l.city].filter(Boolean).join(', ');
  const from = l.summary.minRentPaise !== null ? ` from ${rupees(l.summary.minRentPaise)}/month` : '';
  return {
    title: `${l.name}, ${where}`,
    description: `${GENDER_LABEL[l.gender]} PG in ${where}${from}. ${l.summary.vacantBeds} beds free now. ${l.headline}`.trim(),
    alternates: { canonical: `/pg/${l.slug}` },
    openGraph: { title: `${l.name} · ${where}`, images: l.photos.slice(0, 1) },
  };
}

export default async function ListingPage({ params }: Props) {
  const l = await load((await params).slug);
  const s = l.summary;
  const wa = safeWhatsApp(l.whatsappUrl);
  const where = [l.locality, l.city].filter(Boolean).join(', ');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LodgingBusiness',
    name: l.name,
    address: { '@type': 'PostalAddress', streetAddress: l.address, addressLocality: l.city, addressCountry: 'IN' },
    image: l.photos,
    priceRange: s.minRentPaise !== null ? `${rupees(s.minRentPaise)}–${rupees(s.maxRentPaise ?? s.minRentPaise)} per month` : undefined,
    amenityFeature: l.amenities.map((a) => ({ '@type': 'LocationFeatureSpecification', name: AMENITY_LABEL[a], value: true })),
  };
  return (
    <main className="wrap detail-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="crumbs">
        <Link href="/">Home</Link> / <Link href={`/${citySlug(l.city)}`}>{l.city}</Link> / {l.name}
      </div>

      {l.photos.length ? (
        <div className={`gallery${l.photos.length === 1 ? ' single' : ''}`}>
          <img src={l.photos[0]} alt={`${l.name} photo 1`} />
          {l.photos.length > 1 ? (
            <div className="side">
              {l.photos.slice(1, 3).map((p, i) => (
                <img key={p} src={p} alt={`${l.name} photo ${i + 2}`} loading="lazy" />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="gallery-empty" aria-hidden>
          {l.name.charAt(0)}
        </div>
      )}

      <div className="detail">
        <div>
          <h1>{l.name}</h1>
          <p className="sub">
            {where} · {GENDER_LABEL[l.gender]} · {FOOD_LABEL[l.food]}
          </p>
          <div className="chips" style={{ marginTop: 12 }}>
            {l.verified ? <span className="chip chip-verified">Verified by {SITE.brand}</span> : null}
            {s.vacantBeds > 0 ? <span className="chip chip-live">{s.vacantBeds === 1 ? '1 bed free now' : `${s.vacantBeds} beds free now`}</span> : <span className="chip chip-full">Full right now, ask about the next free bed</span>}
            <span className="chip">Live from the owner&apos;s records</span>
          </div>
          {l.headline ? <p style={{ marginTop: 14, fontSize: 17 }}>{l.headline}</p> : null}

          {s.options.length ? (
            <div className="block">
              <h2>Rooms and rent</h2>
              <table className="options">
                <thead>
                  <tr>
                    <th>Room</th>
                    <th>Free now</th>
                    <th style={{ textAlign: 'right' }}>Rent per person</th>
                  </tr>
                </thead>
                <tbody>
                  {s.options.map((o) => (
                    <tr key={`${o.sharing}-${o.ac}`}>
                      <td>
                        {SHARING_LABEL(o.sharing)}
                        {o.ac ? ' · AC' : ''}
                      </td>
                      <td>{o.vacantBeds > 0 ? `${o.vacantBeds} free` : 'Full'}</td>
                      <td className="num">{rupees(o.fromRentPaise)}/mo</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {l.description ? (
            <div className="block">
              <h2>About this place</h2>
              <p>{l.description}</p>
            </div>
          ) : null}

          {l.amenities.length ? (
            <div className="block">
              <h2>Facilities</h2>
              <div className="amen">
                {l.amenities.map((a) => (
                  <span key={a}>{AMENITY_LABEL[a]}</span>
                ))}
              </div>
            </div>
          ) : null}

          {l.nearby.length || l.mapUrl ? (
            <div className="block">
              <h2>Location</h2>
              {l.address ? <p>{l.address}</p> : null}
              {l.nearby.length ? (
                <ul style={{ color: 'var(--soft)', paddingLeft: 18 }}>
                  {l.nearby.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : null}
              {l.mapUrl ? (
                <a className="btn btn-ghost" href={l.mapUrl} target="_blank" rel="noopener">
                  Open in Google Maps
                </a>
              ) : null}
            </div>
          ) : null}

          {l.rules ? (
            <div className="block">
              <h2>House rules</h2>
              <p>{l.rules}</p>
            </div>
          ) : null}
        </div>

        <aside className="side-card" id="ask">
          {s.minRentPaise !== null ? (
            <div className="from">
              {rupees(s.minRentPaise)} <small>/ month onwards</small>
            </div>
          ) : null}
          <a className="btn btn-wa btn-block" style={{ marginTop: 12 }} href={wa} target="_blank" rel="noopener">
            WhatsApp the owner
          </a>
          <EnquiryForm slug={l.slug} sharings={[...new Set(s.options.map((o) => o.sharing))]} demo={SITE.demo} />
          <p className="note" style={{ marginTop: 10 }}>
            Pay rent directly to the owner. {SITE.brand} never asks you for money.
          </p>
        </aside>
      </div>

      <div className="mobile-cta">
        <a className="btn btn-wa" href={wa} target="_blank" rel="noopener">
          WhatsApp
        </a>
        <a className="btn btn-brand" href="#ask">
          Ask the owner
        </a>
      </div>
    </main>
  );
}
