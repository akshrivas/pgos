/** +919876543210 → +91 98765 43210 */
export function prettyPhone(phone: string | null | undefined): string {
  const d = (phone ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : phone ?? '';
}
