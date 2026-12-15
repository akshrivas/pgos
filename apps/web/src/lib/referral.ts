/** Referral cookies set by /r/<code>: the code (httpOnly) and "slug|FirstName" for the PG page. */
export const REF_COOKIE = 'kn_ref';
export const REF_INFO_COOKIE = 'kn_ref_info';

/** Who invited the visitor to this PG, from the readable cookie (browser only). */
export function readReferrer(slug: string): string | null {
  if (typeof document === 'undefined') return null;
  const raw = document.cookie.split('; ').find((c) => c.startsWith(`${REF_INFO_COOKIE}=`));
  if (!raw) return null;
  const [s, name] = decodeURIComponent(raw.slice(REF_INFO_COOKIE.length + 1)).split('|');
  return s === slug && name ? name : null;
}
