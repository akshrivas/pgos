import { formatINR } from '@pgos/shared';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const METHOD: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', BANK: 'Bank transfer', OTHER: 'Other', DEPOSIT_ADJUST: 'Adjusted from deposit' };
const KIND: Record<string, string> = { RENT: 'Rent', LATE_FEE: 'Late fee', ELECTRICITY: 'Electricity', EXTRA: 'Extra charge', DISCOUNT: 'Discount' };

export interface ReceiptView {
  pgName: string;
  pgAddress: string;
  receiptNo: string | null;
  tenantName: string;
  amountPaise: number;
  method: string;
  purpose: string;
  reference: string | null;
  receivedOn: string;
  receivedBy: string | null;
  cancelled: boolean;
  paidFor: { kind: string; periodStart: string | null; periodEnd: string | null; amountPaise: number }[];
  balancePaise: number;
  footer: string;
  formatDate: (d: string) => string;
}

/** FR-5.4 public receipt page: PG name, tenant, period, amount, method, balance, received by; "Cancelled" after reversal (FR-5.7). */
export function renderReceipt(r: ReceiptView): string {
  const rows = r.paidFor
    .map(
      (p) =>
        `<tr><td>${esc(KIND[p.kind] ?? p.kind)}${p.periodStart && p.periodEnd ? `<div class="muted">${esc(r.formatDate(p.periodStart))} – ${esc(r.formatDate(p.periodEnd))}</div>` : ''}</td><td class="num">${formatINR(p.amountPaise)}</td></tr>`,
    )
    .join('');
  const balance = r.balancePaise > 0 ? `${formatINR(r.balancePaise)} due` : r.balancePaise < 0 ? `${formatINR(-r.balancePaise)} advance` : 'Nil';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Receipt ${esc(r.receiptNo ?? '')} · ${esc(r.pgName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#0B1220;--muted:#64748B;--line:#E7E9EE;--bg:#F5F6F8;--brand:#047857;--red:#DC2626}
*{box-sizing:border-box}body{margin:0;background:var(--bg);font-family:Inter,system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.wrap{max-width:440px;margin:0 auto;padding:24px 16px 48px}
.card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:24px;position:relative;overflow:hidden}
.pg{font-weight:700;font-size:18px;letter-spacing:-.2px}.muted{color:var(--muted);font-size:13px}
.amount{font-size:40px;font-weight:700;letter-spacing:-1.5px;margin:20px 0 4px;font-variant-numeric:tabular-nums}
.tag{display:inline-block;font-size:11px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;padding:4px 10px;border-radius:99px;background:#ECFDF5;color:var(--brand)}
.tag.cancel{background:#FEF2F2;color:var(--red)}
hr{border:0;border-top:1px dashed var(--line);margin:20px 0}
dl{display:grid;grid-template-columns:1fr auto;gap:10px 12px;margin:0;font-size:14px}dt{color:var(--muted)}dd{margin:0;font-weight:500;text-align:right}
table{width:100%;border-collapse:collapse;font-size:14px}td{padding:8px 0;border-bottom:1px solid var(--line);vertical-align:top}.num{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.stamp{position:absolute;top:72px;right:18px;transform:rotate(-14deg);border:3px solid var(--red);color:var(--red);font-weight:700;font-size:22px;letter-spacing:2px;padding:4px 14px;border-radius:8px;opacity:.85}
.foot{text-align:center;margin-top:16px}
</style></head><body><main class="wrap"><section class="card">
<div class="pg">${esc(r.pgName)}</div>${r.pgAddress ? `<div class="muted">${esc(r.pgAddress)}</div>` : ''}
${r.cancelled ? '<div class="stamp">CANCELLED</div>' : ''}
<div class="amount" ${r.cancelled ? 'style="text-decoration:line-through;color:#94A3B8"' : ''}>${formatINR(r.amountPaise)}</div>
<span class="tag ${r.cancelled ? 'cancel' : ''}">${r.cancelled ? 'Cancelled' : r.purpose === 'DEPOSIT' ? 'Deposit received' : 'Payment received'}</span>
<hr><dl>
<dt>Receipt no.</dt><dd>${esc(r.receiptNo ?? '')}</dd>
<dt>Tenant</dt><dd>${esc(r.tenantName)}</dd>
<dt>Date</dt><dd>${esc(r.formatDate(r.receivedOn))}</dd>
<dt>Method</dt><dd>${esc(METHOD[r.method] ?? r.method)}${r.reference ? ` · ${esc(r.reference)}` : ''}</dd>
${r.receivedBy ? `<dt>Received by</dt><dd>${esc(r.receivedBy)}</dd>` : ''}
</dl>
${rows ? `<hr><table>${rows}</table>` : ''}
${r.purpose === 'DUES' && !r.cancelled ? `<hr><dl><dt>Balance after this payment</dt><dd>${balance}</dd></dl>` : ''}
</section>
<p class="muted foot">${esc(r.footer || 'Thank you.')}<br>Digital receipt · PG Manager</p>
</main></body></html>`;
}

export function notFoundPage(): string {
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receipt not found</title></head><body style="font-family:system-ui;padding:40px;text-align:center;color:#334155">Receipt not found.</body></html>';
}
