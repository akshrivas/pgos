import Link from 'next/link';
import { PARTNER_CATEGORIES, type PartnerCategory } from '@pgos/shared';
import { CATEGORY } from '../lib/format';
import { CategoryPic, type PicKind } from './Icons';

/** PGs plus every student service, as one row of tabs for a city. */
export function CategoryNav({ city, active }: { city: string; active: 'PG' | 'ALL' | PartnerCategory }) {
  const tabs: { key: string; href: string; label: string; pic: PicKind }[] = [
    { key: 'PG', href: `/${city}`, label: 'PGs & hostels', pic: 'PG' },
    ...PARTNER_CATEGORIES.filter((c) => c !== 'OTHER').map((c) => ({ key: c, href: `/${city}/services?category=${c}`, label: CATEGORY[c].plural, pic: c as PicKind })),
    { key: 'ALL', href: `/${city}/services`, label: 'All services', pic: 'OTHER' as PicKind },
  ];
  return (
    <nav className="catnav" aria-label="Categories">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={`catnav-tab${t.key === active ? ' on' : ''}`} aria-current={t.key === active ? 'page' : undefined}>
          <span className="catnav-pic">
            <CategoryPic kind={t.pic} size={22} uid={`cn-${t.key}`} />
          </span>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
