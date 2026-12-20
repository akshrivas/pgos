/**
 * Illustrated cover for a PG or a student service that has no photos yet. Flat, warm scenes
 * (room, thali, tiffin, laundry, library, auto, essentials), coloured per business so a page of
 * results never looks empty or repetitive. Photos, when the owner adds them, always win.
 */
export type CoverKind = 'ROOM' | 'MESS' | 'TIFFIN' | 'LAUNDRY' | 'LIBRARY' | 'TRANSPORT' | 'ESSENTIALS' | 'OTHER';

const WALLS = [
  { wall: '#F6E7D3', floor: '#E2C9A6', accent: '#5B2EE5', soft: '#E6DEFF' },
  { wall: '#E4EEEA', floor: '#C9B79C', accent: '#C2552B', soft: '#F6D9C8' },
  { wall: '#F3E3E0', floor: '#D8BFA0', accent: '#2C5E8A', soft: '#D5E3F0' },
  { wall: '#EAE6F4', floor: '#CDB896', accent: '#B7791F', soft: '#F5E3BF' },
  { wall: '#F4EDDC', floor: '#BFA585', accent: '#6B4FA0', soft: '#E2D9F2' },
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function Cover({ kind, seed, className }: { kind: CoverKind; seed: string; className?: string }) {
  const h = hash(seed);
  const p = WALLS[h % WALLS.length]!;
  const flip = (h >> 3) % 2 === 1;
  return (
    <svg className={className} viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" role="img" aria-label="" xmlns="http://www.w3.org/2000/svg">
      <g transform={flip ? 'translate(400 0) scale(-1 1)' : undefined}>{SCENES[kind](p, h)}</g>
    </svg>
  );
}

type Pal = (typeof WALLS)[number];

const SCENES: Record<CoverKind, (p: Pal, h: number) => React.ReactNode> = {
  ROOM: (p) => (
    <>
      <rect width="400" height="250" fill={p.wall} />
      <rect y="186" width="400" height="64" fill={p.floor} />
      <rect y="183" width="400" height="5" fill="#00000010" />
      {/* window */}
      <rect x="226" y="34" width="120" height="96" rx="6" fill="#FFFFFF" />
      <rect x="232" y="40" width="108" height="84" rx="3" fill="#BFE3F2" />
      <circle cx="312" cy="66" r="13" fill="#FFE29A" />
      <path d="M232 112 q30 -22 58 -6 q26 -18 50 0 v18 h-108z" fill="#9CCFB0" />
      {[248, 264, 280, 296, 312, 328].map((x) => (
        <rect key={x} x={x} y="40" width="2.5" height="84" fill="#5B6770" opacity=".55" />
      ))}
      <rect x="222" y="128" width="128" height="7" rx="3" fill="#FFFFFF" />
      {/* shelf */}
      <rect x="40" y="58" width="110" height="6" rx="3" fill={p.floor} />
      <rect x="48" y="38" width="9" height="20" fill={p.accent} />
      <rect x="59" y="42" width="8" height="16" fill="#E8A33D" />
      <rect x="69" y="36" width="10" height="22" fill="#5E7FA8" />
      <circle cx="128" cy="49" r="9" fill="#5FA77E" />
      <rect x="123" y="49" width="10" height="9" rx="2" fill="#C97B4A" />
      {/* bed */}
      <rect x="24" y="120" width="12" height="80" rx="4" fill="#8A5A3B" />
      <rect x="30" y="148" width="176" height="34" rx="8" fill="#FFFFFF" />
      <rect x="30" y="160" width="176" height="24" rx="6" fill={p.accent} />
      <path d={`M120 158 h86 v26 h-86z`} fill={p.accent} />
      <path d="M118 160 l12 22" stroke="#FFFFFF" strokeOpacity=".25" strokeWidth="5" />
      <path d="M150 160 l12 22" stroke="#FFFFFF" strokeOpacity=".25" strokeWidth="5" />
      <path d="M182 160 l12 22" stroke="#FFFFFF" strokeOpacity=".25" strokeWidth="5" />
      <rect x="42" y="134" width="50" height="20" rx="9" fill={p.soft} />
      <rect x="32" y="182" width="8" height="18" fill="#8A5A3B" />
      <rect x="196" y="182" width="8" height="18" fill="#8A5A3B" />
      {/* desk + lamp + books */}
      <rect x="250" y="150" width="120" height="8" rx="3" fill="#A06A43" />
      <rect x="258" y="158" width="7" height="42" fill="#8A5A3B" />
      <rect x="356" y="158" width="7" height="42" fill="#8A5A3B" />
      <rect x="270" y="136" width="34" height="7" rx="1" fill="#E8A33D" />
      <rect x="273" y="129" width="30" height="7" rx="1" fill="#5E7FA8" />
      <rect x="268" y="143" width="38" height="7" rx="1" fill={p.accent} />
      <path d="M340 150 v-28 l-14 -12" stroke="#4A4A4A" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M314 104 l22 -6 l4 14 z" fill="#F4A62A" />
      <ellipse cx="340" cy="150" rx="10" ry="3" fill="#4A4A4A" />
    </>
  ),
  MESS: (p) => (
    <>
      <rect width="400" height="250" fill={p.soft} />
      <circle cx="200" cy="128" r="104" fill="#C9CED3" />
      <circle cx="200" cy="128" r="96" fill="#E3E7EA" />
      <circle cx="200" cy="128" r="88" fill="#D6DBDF" />
      {/* katoris */}
      <circle cx="146" cy="88" r="27" fill="#B9C0C6" />
      <circle cx="146" cy="88" r="22" fill="#E9B23C" />
      <circle cx="140" cy="84" r="3" fill="#C98A1C" />
      <circle cx="152" cy="92" r="2.5" fill="#C98A1C" />
      <circle cx="204" cy="72" r="25" fill="#B9C0C6" />
      <circle cx="204" cy="72" r="20" fill="#7BA05B" />
      <circle cx="198" cy="70" r="5" fill="#5E8743" />
      <circle cx="210" cy="76" r="4" fill="#E07A3F" />
      <circle cx="258" cy="92" r="26" fill="#B9C0C6" />
      <circle cx="258" cy="92" r="21" fill="#FBF7EE" />
      <circle cx="252" cy="90" r="2" fill="#7BA05B" />
      {/* rice + roti */}
      <ellipse cx="224" cy="160" rx="40" ry="28" fill="#FFFDF7" />
      <ellipse cx="216" cy="154" rx="14" ry="8" fill="#FFFFFF" />
      <circle cx="152" cy="154" r="34" fill="#E5BE86" />
      <circle cx="160" cy="150" r="34" fill="#EDCB95" />
      <circle cx="150" cy="140" r="4" fill="#C9934F" opacity=".7" />
      <circle cx="170" cy="160" r="5" fill="#C9934F" opacity=".6" />
      <path d="M262 150 q14 -10 22 6" stroke="#4E8F3A" strokeWidth="6" fill="none" strokeLinecap="round" />
      {/* glass */}
      <rect x="330" y="150" width="34" height="56" rx="6" fill="#FFFFFF" opacity=".75" />
      <rect x="333" y="170" width="28" height="33" rx="4" fill="#CFE8F2" />
      <rect x="36" y="186" width="70" height="10" rx="5" fill="#B9C0C6" transform="rotate(-18 70 190)" />
    </>
  ),
  TIFFIN: (p) => (
    <>
      <rect width="400" height="250" fill={p.wall} />
      <rect y="200" width="400" height="50" fill={p.floor} />
      <ellipse cx="200" cy="206" rx="86" ry="10" fill="#00000018" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="140" y={150 - i * 44} width="120" height="44" rx="10" fill={i === 1 ? '#D3D8DC' : '#C2C8CD'} />
          <rect x="140" y={150 - i * 44} width="120" height="8" rx="4" fill="#E9ECEE" />
          <rect x="150" y={162 - i * 44} width="40" height="5" rx="2.5" fill="#FFFFFF" opacity=".6" />
        </g>
      ))}
      <rect x="150" y="52" width="100" height="14" rx="7" fill="#AEB5BB" />
      <path d="M176 52 q24 -40 48 0" stroke="#8D959C" strokeWidth="7" fill="none" />
      <rect x="128" y="70" width="10" height="130" rx="4" fill="#8D959C" />
      <rect x="262" y="70" width="10" height="130" rx="4" fill="#8D959C" />
      {/* cloth bag */}
      <path d="M44 130 h64 l8 76 h-80z" fill={p.accent} />
      <path d="M58 130 q18 -30 36 0" stroke={p.accent} strokeWidth="6" fill="none" />
      <path d="M48 160 h60" stroke="#FFFFFF" strokeOpacity=".35" strokeWidth="4" strokeDasharray="6 6" />
      {/* steam */}
      <path d="M300 120 q-10 -14 0 -28 q10 -14 0 -28" stroke="#FFFFFF" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".9" />
      <path d="M322 128 q-10 -14 0 -28 q10 -14 0 -28" stroke="#FFFFFF" strokeWidth="4" fill="none" strokeLinecap="round" opacity=".7" />
      <circle cx="334" cy="170" r="22" fill="#E9B23C" />
      <circle cx="334" cy="170" r="16" fill="#F3C65B" />
    </>
  ),
  LAUNDRY: (p) => (
    <>
      <rect width="400" height="250" fill={p.soft} />
      <rect y="196" width="400" height="54" fill={p.floor} />
      <rect x="60" y="62" width="130" height="140" rx="12" fill="#FFFFFF" />
      <rect x="60" y="62" width="130" height="26" rx="12" fill="#E8ECEF" />
      <circle cx="80" cy="75" r="5" fill={p.accent} />
      <rect x="140" y="71" width="38" height="8" rx="4" fill="#C8D0D6" />
      <circle cx="125" cy="146" r="40" fill="#C8D0D6" />
      <circle cx="125" cy="146" r="32" fill="#9FD3E8" />
      <path d="M95 150 q15 -10 30 0 t30 0 v20 q-30 18 -60 0z" fill="#6FB6D6" />
      <circle cx="113" cy="134" r="5" fill="#FFFFFF" opacity=".8" />
      {/* folded clothes */}
      {[
        ['#F4A62A', 0],
        [p.accent, 1],
        ['#7FA7D1', 2],
        ['#E9E1D3', 3],
      ].map(([c, i]) => (
        <rect key={String(i)} x="236" y={182 - Number(i) * 20} width="104" height="18" rx="6" fill={String(c)} />
      ))}
      <rect x="236" y="104" width="104" height="18" rx="6" fill="#E07A5F" />
      {/* hanger */}
      <path d="M300 30 v10 l-34 22 h68 z" stroke="#7A6A58" strokeWidth="3" fill="none" strokeLinejoin="round" />
      <circle cx="300" cy="28" r="4" stroke="#7A6A58" strokeWidth="3" fill="none" />
    </>
  ),
  LIBRARY: (p) => (
    <>
      <rect width="400" height="250" fill={p.wall} />
      <rect y="200" width="400" height="50" fill={p.floor} />
      <rect x="30" y="20" width="170" height="182" rx="6" fill="#8A5A3B" />
      {[28, 84, 140].map((y, r) => (
        <g key={y}>
          <rect x="38" y={y} width="154" height="50" fill="#6E4329" />
          {Array.from({ length: 10 }).map((_, i) => {
            const cols = ['#E8A33D', p.accent, '#5E7FA8', '#C2552B', '#7BA05B', '#F1E4CC'];
            const w = 11 + ((i * 7 + r * 3) % 6);
            const x = 42 + i * 15;
            const hh = 36 + ((i * 5 + r) % 12);
            return x + w < 190 ? <rect key={i} x={x} y={y + 50 - hh} width={w} height={hh} rx="1.5" fill={cols[(i + r) % cols.length]} /> : null;
          })}
        </g>
      ))}
      {/* desk */}
      <rect x="224" y="150" width="150" height="8" rx="3" fill="#A06A43" />
      <rect x="232" y="158" width="7" height="44" fill="#8A5A3B" />
      <rect x="360" y="158" width="7" height="44" fill="#8A5A3B" />
      <rect x="250" y="112" width="62" height="38" rx="3" fill="#3E4A55" />
      <rect x="254" y="116" width="54" height="30" rx="2" fill="#9FC8E0" />
      <rect x="240" y="148" width="82" height="4" rx="2" fill="#2E3740" />
      <path d="M352 150 v-34 l-16 -14" stroke="#4A4A4A" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M322 96 l24 -6 l4 14 z" fill="#F4A62A" />
      <path d="M330 108 l-20 40 h48 z" fill="#FFE29A" opacity=".35" />
    </>
  ),
  TRANSPORT: (p) => (
    <>
      <rect width="400" height="250" fill={p.soft} />
      <rect y="190" width="400" height="60" fill="#B9B3A8" />
      <rect y="214" width="400" height="5" fill="#FFFFFF" opacity=".6" />
      <circle cx="330" cy="60" r="26" fill="#FFE29A" />
      {/* auto rickshaw */}
      <path d="M90 186 v-70 q0 -40 50 -44 h80 q30 0 44 30 l26 50 v34z" fill="#F2C230" />
      <path d="M90 140 h200 v46 h-200z" fill="#2F7A4F" />
      <path d="M110 80 h84 v52 h-84z" fill="#BFE3F2" opacity=".85" />
      <path d="M206 80 h40 l22 52 h-62z" fill="#BFE3F2" opacity=".85" />
      <rect x="84" y="70" width="190" height="10" rx="5" fill="#1F2A30" />
      <circle cx="120" cy="190" r="22" fill="#1F2A30" />
      <circle cx="120" cy="190" r="9" fill="#C8CDD1" />
      <circle cx="270" cy="190" r="22" fill="#1F2A30" />
      <circle cx="270" cy="190" r="9" fill="#C8CDD1" />
      <rect x="292" y="150" width="14" height="8" rx="3" fill="#FFE29A" />
    </>
  ),
  ESSENTIALS: (p) => (
    <>
      <rect width="400" height="250" fill={p.wall} />
      <rect y="200" width="400" height="50" fill={p.floor} />
      {/* water can */}
      <rect x="70" y="70" width="110" height="132" rx="22" fill="#6FB6D6" opacity=".9" />
      <rect x="82" y="86" width="86" height="104" rx="16" fill="#9FD3E8" opacity=".9" />
      <rect x="108" y="50" width="34" height="22" rx="5" fill="#2C5E8A" />
      <rect x="90" y="120" width="70" height="26" rx="6" fill="#FFFFFF" opacity=".85" />
      <rect x="98" y="129" width="54" height="8" rx="4" fill="#2C5E8A" opacity=".7" />
      {/* bag */}
      <path d="M220 110 h120 l-10 92 h-100z" fill={p.accent} />
      <path d="M248 110 q32 -40 64 0" stroke={p.accent} strokeWidth="7" fill="none" />
      <circle cx="250" cy="104" r="18" fill="#E07A3F" />
      <rect x="278" y="76" width="20" height="40" rx="5" fill="#F3E3B5" />
      <path d="M300 92 q20 -30 28 6" stroke="#5E8743" strokeWidth="10" fill="none" strokeLinecap="round" />
    </>
  ),
  OTHER: (p) => (
    <>
      <rect width="400" height="250" fill={p.soft} />
      <circle cx="200" cy="125" r="64" fill="#FFFFFF" />
      <path d="M200 85 l12 26 l28 4 l-20 20 l5 28 l-25 -13 l-25 13 l5 -28 l-20 -20 l28 -4 z" fill={p.accent} />
    </>
  ),
};

/** The brand mark: a house in brand purple wearing a marigold graduation cap. */
export function Logo({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lg-house" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#4C1DD8" />
        </linearGradient>
      </defs>
      <path d="M6 24 24 9l18 15" stroke="url(#lg-house)" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11 23v17a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3V23" stroke="url(#lg-house)" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="20.5" y="31" width="7" height="12" rx="2" fill="#FFB800" />
      <path d="M24 2 36 7.5 24 13 12 7.5z" fill="#1F1147" />
      <path d="M17.5 10v4.2c4 2.4 9 2.4 13 0V10L24 13z" fill="#1F1147" />
      <path d="M35 8v6" stroke="#FFB800" strokeWidth="2" strokeLinecap="round" />
      <circle cx="35" cy="15" r="1.8" fill="#FFB800" />
    </svg>
  );
}
