import Link from 'next/link';
import { PARTNER_CATEGORIES, type PartnerCategory } from '@pgos/shared';
import { CATEGORY } from '../lib/format';

/** PGs plus every student service, as one row of tabs for a city. */
export function CategoryNav({ city, active }: { city: string; active: 'PG' | 'ALL' | PartnerCategory }) {
  const tabs: { key: string; href: string; label: string }[] = [
    { key: 'PG', href: `/${city}`, label: '🏠 PGs & hostels' },
    ...PARTNER_CATEGORIES.filter((c) => c !== 'OTHER').map((c) => ({ key: c, href: `/${city}/services?category=${c}`, label: `${CATEGORY[c].icon} ${CATEGORY[c].plural}` })),
    { key: 'ALL', href: `/${city}/services`, label: 'All services' },
  ];
  return (
    <nav className="catnav" aria-label="Categories">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={`catnav-tab${t.key === active ? ' on' : ''}`} aria-current={t.key === active ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
