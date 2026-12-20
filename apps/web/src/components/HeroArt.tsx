/**
 * Home hero picture: a sunny student town (coaching towers, a Rajasthani chhatri, trees) with two
 * students, drawn flat so it loads instantly and never needs a stock photo.
 */
export function HeroArt({ className }: { className?: string }) {
  const skin = '#C98B5E';
  const skinShade = '#B57A50';
  const hair = '#221A1A';
  return (
    <svg className={className} viewBox="0 0 600 440" role="img" aria-label="Two students outside PGs in Kota" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="ha-tower" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F3D9C4" />
          <stop offset="1" stopColor="#E6BFA3" />
        </linearGradient>
        <linearGradient id="ha-tower2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E4DAFF" />
          <stop offset="1" stopColor="#CBBBF7" />
        </linearGradient>
        <linearGradient id="ha-pink" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E8A07F" />
          <stop offset="1" stopColor="#D9785A" />
        </linearGradient>
        <radialGradient id="ha-sun" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#FFE9A8" />
          <stop offset="1" stopColor="#FFE9A8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* sun and clouds */}
      <circle cx="470" cy="70" r="90" fill="url(#ha-sun)" />
      <circle cx="470" cy="70" r="30" fill="#FFD66B" />
      <g fill="#FFFFFF" opacity=".95">
        <ellipse cx="160" cy="70" rx="46" ry="15" />
        <ellipse cx="190" cy="58" rx="28" ry="18" />
        <ellipse cx="545" cy="140" rx="40" ry="12" />
        <ellipse cx="566" cy="130" rx="22" ry="14" />
      </g>

      {/* far towers */}
      <g>
        <rect x="150" y="150" width="70" height="270" rx="4" fill="url(#ha-tower2)" />
        <rect x="228" y="110" width="84" height="310" rx="4" fill="url(#ha-tower)" />
        <rect x="520" y="170" width="70" height="250" rx="4" fill="url(#ha-tower2)" />
        {Array.from({ length: 9 }).map((_, r) =>
          [0, 1, 2].map((c) => <rect key={`a${r}${c}`} x={238 + c * 24} y={124 + r * 30} width="14" height="16" rx="2" fill="#FFFFFF" opacity=".75" />),
        )}
        {Array.from({ length: 8 }).map((_, r) =>
          [0, 1].map((c) => <rect key={`b${r}${c}`} x={162 + c * 26} y={166 + r * 30} width="16" height="14" rx="2" fill="#FFFFFF" opacity=".7" />),
        )}
        {Array.from({ length: 7 }).map((_, r) =>
          [0, 1].map((c) => <rect key={`c${r}${c}`} x={532 + c * 26} y={186 + r * 30} width="16" height="14" rx="2" fill="#FFFFFF" opacity=".7" />),
        )}
      </g>

      {/* chhatri building (Rajasthan touch) */}
      <g>
        <rect x="40" y="250" width="110" height="170" rx="4" fill="url(#ha-pink)" />
        <path d="M58 250 v-24 h74 v24" fill="#E8A07F" />
        <path d="M70 226 q25 -40 50 0z" fill="#F2B596" />
        <rect x="92" y="180" width="6" height="8" fill="#F2B596" />
        <circle cx="95" cy="178" r="4" fill="#FFC727" />
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => (
            <path key={`w${r}${c}`} d={`M${56 + c * 32} ${300 + r * 38} v-16 q8 -12 16 0 v16z`} fill="#FFF1E6" opacity=".85" />
          )),
        )}
        <rect x="40" y="262" width="110" height="5" fill="#C9654A" opacity=".5" />
      </g>

      {/* near PG block */}
      <g>
        <rect x="300" y="200" width="150" height="220" rx="6" fill="#FFFFFF" />
        <rect x="300" y="200" width="150" height="16" rx="6" fill="#7B4DF5" />
        {Array.from({ length: 5 }).map((_, r) =>
          [0, 1, 2, 3].map((c) => <rect key={`p${r}${c}`} x={312 + c * 34} y={228 + r * 36} width="24" height="22" rx="3" fill={(r + c) % 3 === 0 ? '#FFE08A' : '#CFE6FF'} />),
        )}
      </g>

      {/* trees and ground */}
      <rect x="0" y="404" width="600" height="36" fill="#BFE6B5" />
      <rect x="0" y="414" width="600" height="26" fill="#A6D89A" />
      {[
        [22, 372, 30],
        [140, 380, 24],
        [296, 384, 22],
        [586, 376, 30],
      ].map(([x, y, r]) => (
        <g key={x}>
          <rect x={x! - 3} y={y!} width="6" height="36" fill="#8A5A3B" />
          <circle cx={x} cy={y} r={r} fill="#6DBE62" />
          <circle cx={x! - r! / 2} cy={y! + 6} r={r! * 0.7} fill="#5AAE52" />
        </g>
      ))}

      {/* ---- boy: denim shirt, backpack, thumbs up ---- */}
      <g>
        <ellipse cx="384" cy="430" rx="52" ry="7" fill="#000" opacity=".12" />
        <rect x="336" y="232" width="24" height="86" rx="10" fill="#F26B1D" />
        <rect x="362" y="318" width="19" height="104" rx="8" fill="#2F3F66" />
        <rect x="386" y="318" width="19" height="104" rx="8" fill="#283759" />
        <ellipse cx="368" cy="425" rx="15" ry="7" fill="#F5F5F5" />
        <ellipse cx="398" cy="425" rx="15" ry="7" fill="#F5F5F5" />
        <path d="M350 246 q0 -26 30 -28 h8 q30 2 30 28 v82 h-68z" fill="#4F7CC9" />
        <path d="M372 218 l11 22 l11 -22z" fill="#FFFFFF" />
        <path d="M383 240 v86" stroke="#3E68AE" strokeWidth="2" />
        <path d="M358 230 q-4 40 2 92" stroke="#D85A12" strokeWidth="7" fill="none" strokeLinecap="round" />
        {/* left arm down */}
        <path d="M354 250 q-14 34 -8 70" stroke="#4F7CC9" strokeWidth="19" fill="none" strokeLinecap="round" />
        <circle cx="346" cy="326" r="10" fill={skin} />
        {/* right arm, thumbs up */}
        <path d="M414 252 q22 26 28 44" stroke="#4F7CC9" strokeWidth="19" fill="none" strokeLinecap="round" />
        <path d="M444 296 l4 -40" stroke="#4F7CC9" strokeWidth="17" fill="none" strokeLinecap="round" />
        <rect x="438" y="226" width="22" height="20" rx="8" fill={skin} />
        <rect x="446" y="208" width="9" height="22" rx="4.5" fill={skin} />
        {/* neck + head */}
        <rect x="375" y="194" width="17" height="26" rx="6" fill={skinShade} />
        <ellipse cx="358" cy="172" rx="6" ry="9" fill={skin} />
        <ellipse cx="410" cy="172" rx="6" ry="9" fill={skin} />
        <ellipse cx="384" cy="168" rx="27" ry="32" fill={skin} />
        <path d="M356 166 q-6 -50 30 -50 q34 0 28 48 q-6 -24 -28 -26 q-22 0 -30 28z" fill={hair} />
        <path d="M362 136 q10 -14 28 -10" stroke="#3A2E2E" strokeWidth="4" fill="none" strokeLinecap="round" />
        <circle cx="374" cy="170" r="3" fill={hair} />
        <circle cx="395" cy="170" r="3" fill={hair} />
        <path d="M369 162 q5 -4 10 0 M389 162 q5 -4 10 0" stroke={hair} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M372 184 q12 12 24 0" stroke="#7A3B2A" strokeWidth="3" fill="#FFFFFF" strokeLinecap="round" />
      </g>

      {/* ---- girl: kurti, books ---- */}
      <g>
        <ellipse cx="500" cy="430" rx="46" ry="7" fill="#000" opacity=".12" />
        <rect x="518" y="234" width="20" height="74" rx="8" fill="#5B2EE5" />
        <rect x="484" y="330" width="16" height="92" rx="7" fill="#3B2F5C" />
        <rect x="504" y="330" width="16" height="92" rx="7" fill="#33284F" />
        <ellipse cx="490" cy="425" rx="13" ry="6" fill="#FFC727" />
        <ellipse cx="514" cy="425" rx="13" ry="6" fill="#FFC727" />
        {/* hair behind */}
        <path d="M470 180 q-4 -58 32 -58 q36 0 32 58 v54 q-32 14 -64 0z" fill={hair} />
        <path d="M472 252 q0 -28 30 -30 q30 2 30 30 l10 92 h-80z" fill="#F0386B" />
        <path d="M462 334 h80 v10 h-80z" fill="#FFC727" />
        <path d="M494 222 l8 16 l8 -16z" fill={skinShade} />
        {/* books + arms */}
        <rect x="476" y="268" width="50" height="14" rx="3" fill="#FFC727" />
        <rect x="479" y="282" width="46" height="13" rx="3" fill="#2A6FE0" />
        <rect x="477" y="295" width="49" height="12" rx="3" fill="#16A34A" />
        <path d="M478 256 q-12 26 4 40" stroke="#E02A5D" strokeWidth="15" fill="none" strokeLinecap="round" />
        <path d="M528 256 q12 26 -4 40" stroke="#E02A5D" strokeWidth="15" fill="none" strokeLinecap="round" />
        <circle cx="484" cy="298" r="8" fill={skin} />
        <circle cx="522" cy="298" r="8" fill={skin} />
        {/* head */}
        <rect x="494" y="200" width="15" height="24" rx="6" fill={skinShade} />
        <ellipse cx="502" cy="180" rx="24" ry="29" fill={skin} />
        <path d="M477 178 q-2 -44 26 -44 q28 0 24 44 q-10 -26 -24 -26 q-16 0 -26 26z" fill={hair} />
        <circle cx="477" cy="186" r="3" fill="#FFC727" />
        <circle cx="527" cy="186" r="3" fill="#FFC727" />
        <circle cx="493" cy="182" r="2.8" fill={hair} />
        <circle cx="512" cy="182" r="2.8" fill={hair} />
        <path d="M491 196 q11 9 22 0" stroke="#7A3B2A" strokeWidth="3" fill="#FFFFFF" strokeLinecap="round" />
        <circle cx="487" cy="192" r="4" fill="#F49C9C" opacity=".45" />
        <circle cx="518" cy="192" r="4" fill="#F49C9C" opacity=".45" />
      </g>
    </svg>
  );
}
