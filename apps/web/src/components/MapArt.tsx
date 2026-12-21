/**
 * Home hero picture: a friendly, made-up city map (roads, river, parks, blocks) dotted with home pins.
 * Deliberately not any real city: the site is for anyone moving anywhere.
 */
const PINS: [number, number, number][] = [
  [118, 132, 0.8],
  [356, 96, 0.75],
  [438, 262, 0.85],
  [182, 318, 0.75],
  [300, 372, 0.7],
];

function Pin({ x, y, s, hero }: { x: number; y: number; s: number; hero?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {hero ? (
        <>
          <circle r="46" cy="4" fill="#E63E4C" opacity=".10">
            <animate attributeName="r" values="30;54;30" dur="3s" repeatCount="indefinite" />
            <animate attributeName="opacity" values=".22;0;.22" dur="3s" repeatCount="indefinite" />
          </circle>
          <circle r="26" cy="4" fill="#E63E4C" opacity=".14" />
        </>
      ) : null}
      <ellipse cx="0" cy="6" rx="10" ry="3.5" fill="#000" opacity=".15" />
      <path d="M0 4s-22-18.7-22-35.7a22 22 0 0 1 44 0C22-14.7 0 4 0 4z" fill="url(#ma-pin)" />
      <path d="M-11-30 0-40l11 10v12.5a1.5 1.5 0 0 1-1.5 1.5h-19a1.5 1.5 0 0 1-1.5-1.5z" fill="#fff" />
      <rect x="-3.5" y="-27" width="7" height="10" rx="1.4" fill="#FFB547" />
    </g>
  );
}

export function MapArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 560 460" role="img" aria-label="A city map with homes marked" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ma-pin" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF7A59" />
          <stop offset="1" stopColor="#E63E4C" />
        </linearGradient>
        <clipPath id="ma-clip">
          <rect width="560" height="460" rx="34" />
        </clipPath>
      </defs>
      <g clipPath="url(#ma-clip)">
        <rect width="560" height="460" fill="#F5F0E8" />
        {/* city blocks */}
        {Array.from({ length: 7 }).map((_, r) =>
          Array.from({ length: 8 }).map((__, c) => (
            <rect key={`${r}-${c}`} x={c * 72 + 8} y={r * 68 + 8} width="58" height="52" rx="9" fill={(r * 3 + c) % 5 === 0 ? '#EDE5D8' : '#F0EADF'} />
          )),
        )}
        {/* parks */}
        <path d="M30 190 q40 -30 90 -6 q30 30 -6 62 q-50 22 -84 -6 q-20 -24 0 -50z" fill="#CFE8C9" />
        <path d="M392 330 q50 -22 102 6 q24 34 -12 56 q-60 16 -92 -10 q-18 -30 2 -52z" fill="#CFE8C9" />
        <circle cx="70" cy="214" r="9" fill="#A9D59E" />
        <circle cx="96" cy="206" r="7" fill="#A9D59E" />
        <circle cx="448" cy="356" r="9" fill="#A9D59E" />
        {/* river */}
        <path d="M-20 70 C 120 60, 160 150, 260 170 S 420 150, 600 230" stroke="#BFE0F2" strokeWidth="34" fill="none" strokeLinecap="round" />
        <path d="M-20 70 C 120 60, 160 150, 260 170 S 420 150, 600 230" stroke="#D7ECF8" strokeWidth="14" fill="none" strokeLinecap="round" />
        {/* roads */}
        <g stroke="#FFFFFF" strokeLinecap="round" fill="none">
          <path d="M0 290 H560" strokeWidth="18" />
          <path d="M250 0 V460" strokeWidth="18" />
          <path d="M0 420 C 160 400, 260 250, 560 120" strokeWidth="14" />
          <path d="M80 0 V460 M420 0 V460 M0 150 H560" strokeWidth="8" />
        </g>
        <g stroke="#FFD58A" strokeLinecap="round" fill="none" strokeDasharray="10 12">
          <path d="M0 290 H560" strokeWidth="2.5" />
          <path d="M250 0 V460" strokeWidth="2.5" />
        </g>
        {/* route from a pin to the hero pin */}
        <path d="M182 318 C 210 300, 240 290, 270 250" stroke="#E63E4C" strokeWidth="4" strokeDasharray="2 9" strokeLinecap="round" fill="none" />
        {PINS.map(([x, y, s]) => (
          <Pin key={`${x}-${y}`} x={x} y={y} s={s} />
        ))}
        <Pin x={276} y={246} s={1.35} hero />
      </g>
    </svg>
  );
}
