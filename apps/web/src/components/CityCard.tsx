import Link from 'next/link';
import { citySlug } from '../lib/format';

const TONES = [
  ['#FF7A59', '#E63E4C'],
  ['#5B6CFF', '#3A3FD4'],
  ['#18B39A', '#0E8C7E'],
  ['#FFB547', '#F08A24'],
  ['#9B6BFF', '#6C3FE0'],
  ['#2BA3E8', '#1C74C7'],
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** A city tile: coloured skyline badge, name and how many places are listed. */
export function CityCard({ city, listings }: { city: string; listings: number }) {
  const [a, b] = TONES[hash(city) % TONES.length]!;
  const h = hash(city);
  const bars = Array.from({ length: 7 }, (_, i) => 14 + ((h >> (i * 3)) % 7) * 5);
  return (
    <Link href={`/${citySlug(city)}`} className="city-card">
      <svg className="city-badge" viewBox="0 0 84 64" aria-hidden>
        <defs>
          <linearGradient id={`cc-${citySlug(city)}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        </defs>
        <rect width="84" height="64" rx="16" fill={`url(#cc-${citySlug(city)})`} />
        {bars.map((hgt, i) => (
          <rect key={i} x={6 + i * 10.5} y={64 - hgt} width="8" height={hgt} rx="1.5" fill="#fff" opacity={0.18 + (i % 3) * 0.08} />
        ))}
        <circle cx="66" cy="16" r="6" fill="#fff" opacity=".35" />
      </svg>
      <span className="city-text">
        <b>{city}</b>
        <small>{listings === 1 ? '1 place listed' : `${listings} places listed`}</small>
      </span>
      <span className="city-go" aria-hidden>
        →
      </span>
    </Link>
  );
}
