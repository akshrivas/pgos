/**
 * Icons for the student website. Category icons are glossy, two-tone pictures (like app tiles);
 * UI icons are simple 24px line icons that take the text colour.
 */
import type { PartnerCategory } from '@pgos/shared';

type P = { size?: number; className?: string };

const line = (d: React.ReactNode) =>
  function LineIcon({ size = 22, className }: P) {
    return (
      <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {d}
      </svg>
    );
  };

export const ISearch = line(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>,
);
export const IFilter = line(
  <>
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </>,
);
export const IHome = line(
  <>
    <path d="M3 11 12 4l9 7" />
    <path d="M5 10v10h14V10" />
    <path d="M10 20v-6h4v6" />
  </>,
);
export const ICompass = line(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m15.5 8.5-2 5-5 2 2-5z" />
  </>,
);
export const IHeart = line(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />);
export const IUser = line(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </>,
);
export const IKey = line(
  <>
    <path d="M4 11h16v9H4z" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    <path d="M12 15v2" />
  </>,
);
export const IPin = line(
  <>
    <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" />
    <circle cx="12" cy="9" r="2.5" />
  </>,
);
export const IArrow = line(<path d="M5 12h14M13 6l6 6-6 6" />);
export const IChevron = line(<path d="m6 9 6 6 6-6" />);
export const IShield = line(
  <>
    <path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" />
    <path d="m9 12 2 2 4-4" />
  </>,
);
export const IChat = line(
  <>
    <path d="M4 5h16v11H9l-5 4z" />
    <path d="M8 10h8" />
  </>,
);
export const IUsers = line(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M17 14c2.5 0 4 1.3 4.6 4" />
  </>,
);
export const IRupee = line(
  <>
    <path d="M7 4h10M7 8.5h10M7 4c4.5 0 6 2 6 4.5S11.5 13 7 13l7 7" />
  </>,
);
export const IBolt = line(<path d="M13 2 4 14h7l-1 8 9-12h-7z" />);
export const IClock = line(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
);
export const IGift = line(
  <>
    <path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13" />
    <path d="M12 7c-2-3-6-3-6-.5S10 7 12 7c2 0 6 .5 6-.5S14 4 12 7z" />
  </>,
);

export function IHeartFill({ size = 22, className }: P) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="#F0386B" stroke="#F0386B" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function IStar({ size = 14, className }: P) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3L12 17.3l-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z" fill="#FFB800" />
    </svg>
  );
}

/* ---------- Glossy category pictures (viewBox 64) ---------- */

function Gloss({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={from} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  );
}

const PICS: Record<'PG' | 'HOSTEL' | PartnerCategory, (u: string) => React.ReactNode> = {
  PG: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#FF7A59" to="#E63E4C" />
        <Gloss id={`${u}b`} from="#FFFFFF" to="#FFE4DE" />
      </defs>
      <ellipse cx="32" cy="57" rx="20" ry="3.5" fill="#E63E4C" opacity=".18" />
      <path d="M12 30 32 13l20 17v23a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3z" fill={`url(#${u}b)`} />
      <path d="M7 31 32 9l25 22" stroke={`url(#${u}a)`} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="26" y="38" width="12" height="18" rx="2.5" fill={`url(#${u}a)`} />
      <rect x="16" y="33" width="8" height="8" rx="2" fill="#FFB547" />
      <rect x="40" y="33" width="8" height="8" rx="2" fill="#FFB547" />
      <rect x="42" y="12" width="6" height="11" rx="1.5" fill="#C9353F" />
    </>
  ),
  HOSTEL: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#5EB8FF" to="#2A6FE0" />
        <Gloss id={`${u}b`} from="#FFFFFF" to="#DCEBFF" />
      </defs>
      <ellipse cx="32" cy="55" rx="24" ry="3.5" fill="#2A6FE0" opacity=".18" />
      <rect x="6" y="16" width="7" height="36" rx="3" fill={`url(#${u}a)`} />
      <rect x="51" y="30" width="7" height="22" rx="3" fill={`url(#${u}a)`} />
      <rect x="10" y="34" width="46" height="12" rx="4" fill={`url(#${u}a)`} />
      <rect x="10" y="28" width="46" height="8" rx="4" fill={`url(#${u}b)`} />
      <rect x="14" y="21" width="15" height="9" rx="4.5" fill="#FFFFFF" stroke="#BFD9FF" strokeWidth="1.5" />
      <path d="M30 28h26" stroke="#FFC727" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  MESS: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#FFD25E" to="#FF8A1F" />
        <Gloss id={`${u}b`} from="#FFE9A8" to="#FFB547" />
      </defs>
      <ellipse cx="32" cy="55" rx="24" ry="3.5" fill="#FF8A1F" opacity=".2" />
      <circle cx="32" cy="15" r="4" fill={`url(#${u}a)`} />
      <path d="M9 44a23 23 0 0 1 46 0z" fill={`url(#${u}a)`} />
      <path d="M17 36a16 16 0 0 1 10-11" stroke="#FFFFFF" strokeOpacity=".55" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <rect x="5" y="44" width="54" height="7" rx="3.5" fill={`url(#${u}b)`} />
    </>
  ),
  TIFFIN: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#FF8FA8" to="#F0386B" />
        <Gloss id={`${u}b`} from="#F4F6F8" to="#C9D0D6" />
      </defs>
      <ellipse cx="32" cy="57" rx="18" ry="3" fill="#F0386B" opacity=".18" />
      <path d="M22 16q10-12 20 0" stroke="#9AA4AD" strokeWidth="4" fill="none" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="16" y={18 + i * 12} width="32" height="11" rx="4" fill={`url(#${u}${i === 1 ? 'a' : 'b'})`} />
          <rect x="16" y={18 + i * 12} width="32" height="3" rx="1.5" fill="#FFFFFF" opacity=".6" />
        </g>
      ))}
      <rect x="12" y="20" width="4" height="34" rx="2" fill="#9AA4AD" />
      <rect x="48" y="20" width="4" height="34" rx="2" fill="#9AA4AD" />
    </>
  ),
  LAUNDRY: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#5ED0F5" to="#1E88E5" />
        <Gloss id={`${u}b`} from="#FFFFFF" to="#DDEFFC" />
      </defs>
      <ellipse cx="32" cy="58" rx="20" ry="3" fill="#1E88E5" opacity=".2" />
      <rect x="12" y="7" width="40" height="49" rx="8" fill={`url(#${u}a)`} />
      <rect x="15" y="10" width="34" height="8" rx="3" fill="#FFFFFF" opacity=".35" />
      <circle cx="19.5" cy="14" r="2" fill="#FFFFFF" />
      <circle cx="32" cy="36" r="13" fill={`url(#${u}b)`} />
      <circle cx="32" cy="36" r="9" fill="#7FD3F7" />
      <path d="M23.5 38q4.25-3 8.5 0t8.5 0v2a9 9 0 0 1-17 0z" fill="#3BA7E6" />
    </>
  ),
  LIBRARY: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#4ADE80" to="#16A34A" />
        <Gloss id={`${u}b`} from="#FF7A7A" to="#DC2626" />
        <Gloss id={`${u}c`} from="#60A5FA" to="#2563EB" />
      </defs>
      <ellipse cx="32" cy="56" rx="24" ry="3.5" fill="#16A34A" opacity=".18" />
      <rect x="9" y="40" width="46" height="12" rx="3.5" fill={`url(#${u}b)`} />
      <rect x="12" y="43" width="40" height="6" rx="2" fill="#FFF3E0" />
      <rect x="12" y="27" width="42" height="12" rx="3.5" fill={`url(#${u}a)`} />
      <rect x="15" y="30" width="36" height="6" rx="2" fill="#F0FFF4" />
      <rect x="16" y="14" width="36" height="12" rx="3.5" fill={`url(#${u}c)`} />
      <rect x="19" y="17" width="30" height="6" rx="2" fill="#EEF5FF" />
    </>
  ),
  TRANSPORT: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#FFB35C" to="#F26B1D" />
        <Gloss id={`${u}b`} from="#E8F6FF" to="#B9E0F7" />
      </defs>
      <ellipse cx="32" cy="55" rx="24" ry="3.5" fill="#F26B1D" opacity=".2" />
      <path d="M8 44V32q0-6 6-9l6-9h24l6 9q6 3 6 9v12z" fill={`url(#${u}a)`} />
      <path d="M22 17h20l4 8H18z" fill={`url(#${u}b)`} />
      <rect x="10" y="33" width="8" height="4" rx="2" fill="#FFF1C2" />
      <rect x="46" y="33" width="8" height="4" rx="2" fill="#FFF1C2" />
      <circle cx="18" cy="46" r="6" fill="#2D2A3E" />
      <circle cx="46" cy="46" r="6" fill="#2D2A3E" />
      <circle cx="18" cy="46" r="2.2" fill="#C9CDD8" />
      <circle cx="46" cy="46" r="2.2" fill="#C9CDD8" />
    </>
  ),
  ESSENTIALS: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#C084FC" to="#9333EA" />
        <Gloss id={`${u}b`} from="#FFE08A" to="#FFB800" />
      </defs>
      <ellipse cx="32" cy="57" rx="20" ry="3" fill="#9333EA" opacity=".18" />
      <path d="M14 22h36l-3 32H17z" fill={`url(#${u}a)`} />
      <path d="M23 22q0-12 9-12t9 12" stroke="#7E22CE" strokeWidth="4" fill="none" />
      <circle cx="32" cy="36" r="7" fill={`url(#${u}b)`} />
      <path d="M17 26h30" stroke="#FFFFFF" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  OTHER: (u) => (
    <>
      <defs>
        <Gloss id={`${u}a`} from="#FF7A59" to="#E63E4C" />
      </defs>
      {[14, 38].flatMap((x) => [14, 38].map((y) => <rect key={`${x}${y}`} x={x} y={y} width="13" height="13" rx="4" fill={`url(#${u}a)`} />))}
    </>
  ),
};

export type PicKind = keyof typeof PICS;

/** A glossy category picture. `uid` keeps gradient ids unique on a page. */
export function CategoryPic({ kind, size = 44, uid }: { kind: PicKind; size?: number; uid?: string }) {
  const u = `cp-${uid ?? kind}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      {PICS[kind](u)}
    </svg>
  );
}
