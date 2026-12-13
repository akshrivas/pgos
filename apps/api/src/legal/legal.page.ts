/**
 * Terms of Service and Privacy Policy, served as public pages at /terms and /privacy.
 *
 * DRAFT: written from what the app actually does, to be reviewed by a lawyer before launch.
 * Fill the LEGAL details below; while any of them still holds a "[...]" placeholder, both
 * pages show a "Draft" banner. When the hosting region changes, update DATA_LOCATION.
 */
export const LEGAL = {
  appName: 'PG Manager',
  companyName: '[Company legal name]',
  address: '[Registered address]',
  email: '[support email]',
  grievanceOfficer: '[Name of the Grievance Officer]',
  jurisdiction: '[City]',
  effectiveDate: '[Date]',
};

/** Where the data is stored today (Vercel functions + Neon database). Keep this true. */
const DATA_LOCATION = 'servers in the United States (Washington, D.C. region)';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const isDraft = () => Object.values(LEGAL).some((v) => v.includes('['));

function page(title: string, body: string): string {
  const draft = isDraft()
    ? '<div class="draft">Draft. This document is being reviewed and is not yet final.</div>'
    : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(LEGAL.appName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#0B1220;--soft:#334155;--muted:#64748B;--line:#E7E9EE;--bg:#F5F6F8;--brand:#047857}
*{box-sizing:border-box}body{margin:0;background:var(--bg);font-family:Inter,system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;line-height:1.6}
main{max-width:720px;margin:0 auto;padding:32px 16px 64px}
.card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:28px 24px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px}p,li{color:var(--soft);font-size:15px}
.muted{color:var(--muted);font-size:13px}a{color:var(--brand)}
.draft{background:#FFFBEB;color:#92400E;border:1px solid #FDE68A;border-radius:12px;padding:10px 14px;margin-bottom:16px;font-size:14px}
nav{margin-bottom:16px;font-size:14px}nav a{margin-right:16px}
</style></head><body><main>
<nav><a href="/terms">Terms of Service</a><a href="/privacy">Privacy Policy</a></nav>
${draft}<div class="card"><h1>${esc(title)}</h1><p class="muted">${esc(LEGAL.appName)} · Effective ${esc(LEGAL.effectiveDate)}</p>${body}</div>
</main></body></html>`;
}

export function termsPage(): string {
  const n = esc(LEGAL.appName);
  const c = esc(LEGAL.companyName);
  return page(
    'Terms of Service',
    `
<p>These terms are an agreement between you and ${c} ("we") for the use of ${n}, an app that helps owners and managers of paying-guest accommodation (PGs), hostels and similar properties keep records of rooms, tenants, rent, deposits, expenses and attendance.</p>
<h2>1. Who can use ${n}</h2>
<p>You must be at least 18 years old and run, own or manage the property you set up, or be invited by its owner. You sign in with a one-time code sent to your mobile number. Keep your phone secure; actions taken from your account are treated as yours.</p>
<h2>2. Owners and managers</h2>
<p>The owner of an account can invite managers and decide which properties they see. The owner is responsible for what their managers do in the app.</p>
<h2>3. Money</h2>
<p>${n} is a record-keeping tool. Rent and deposits are paid by tenants directly to the owner, by cash, UPI or bank transfer. We do not collect, hold or transfer rent or deposits, and we take no share of them. Receipts and balances in the app are based on the entries you make; you are responsible for their accuracy.</p>
<h2>4. Tenant information and consent</h2>
<p>You may enter information about your tenants and their parents or guardians, including names, phone numbers and ID numbers. You confirm that you have a lawful reason to keep it and that you have obtained the person's consent where the law requires it, including the consent of a parent or guardian for a tenant under 18. Messages to tenants and parents are sent from your own phone through WhatsApp; you are responsible for what you send.</p>
<h2>5. Fees</h2>
<p>Some features may be offered free and others on a paid plan. Prices and what each plan includes are shown in the app or on our website before you pay. Fees are exclusive of GST unless stated otherwise. We will tell you in advance before we change the price of a plan you are on.</p>
<h2>6. Acceptable use</h2>
<p>Do not use ${n} for anything unlawful, to harass anyone, to enter false records, or to try to access another business's data or interfere with the service.</p>
<h2>7. Your data</h2>
<p>The records you enter belong to you. How we handle personal data is described in our <a href="/privacy">Privacy Policy</a>. You can ask us for a copy of your records, or to close your account, at ${esc(LEGAL.email)}.</p>
<h2>8. Availability and changes</h2>
<p>We work to keep ${n} available and accurate, but it is provided "as is". We may change or improve features. We will give reasonable notice before removing a feature you rely on or ending the service.</p>
<h2>9. Limitation of liability</h2>
<p>To the extent the law allows, we are not liable for indirect or consequential losses, or for losses arising from records entered incorrectly. Our total liability to you is limited to the fees you paid us in the 12 months before the claim.</p>
<h2>10. Ending your use</h2>
<p>You can stop using ${n} at any time. We may suspend an account that breaks these terms, after telling you why where we reasonably can.</p>
<h2>11. Law and disputes</h2>
<p>These terms are governed by the laws of India. Courts at ${esc(LEGAL.jurisdiction)} have jurisdiction.</p>
<h2>12. Contact</h2>
<p>${c}, ${esc(LEGAL.address)}. Email: ${esc(LEGAL.email)}.</p>`,
  );
}

export function privacyPage(): string {
  const n = esc(LEGAL.appName);
  const c = esc(LEGAL.companyName);
  return page(
    'Privacy Policy',
    `
<p>This policy explains what personal data ${n} handles, why, and the choices you have. It is written for owners and managers who use the app, and for tenants and parents whose details an owner enters. It follows the Digital Personal Data Protection Act, 2023.</p>
<h2>1. Who is responsible</h2>
<p>For records about a property's tenants, the owner of that property decides what is entered and why; ${c} processes those records on the owner's behalf to run the app. For the owner's and managers' own account details, ${c} is responsible.</p>
<h2>2. What we collect</h2>
<ul>
<li><b>Owners and managers:</b> name, mobile number, the business and property details you enter, and a record of actions taken in the app (the activity log).</li>
<li><b>Tenants:</b> name, mobile number, and optionally an alternate number, occupation, home address, notes, and an ID type and number with the tenant's consent.</li>
<li><b>Parents or guardians:</b> name and mobile number, if the owner enters them, so receipts, reminders and absence notes can be sent to them.</li>
<li><b>Students on the website:</b> if you sign in with Google, your name, email address and profile photo from Google; then the mobile number, exam, coaching and home city you choose to add, and the PGs and services you ask. Your number is shared only with the places you ask. You can sign out at any time.</li>
<li><b>Records:</b> rooms and beds, stays, rent and other charges, payments and receipts, deposits, expenses and attendance.</li>
<li><b>Device data:</b> a device identifier for keeping you signed in, and a notification token if you allow notifications.</li>
</ul>
<h2>3. Why we use it</h2>
<p>Only to provide the app: signing you in, keeping the records, working out balances, producing receipts and reports, and preparing WhatsApp messages. We do not sell personal data or use it for advertising.</p>
<h2>4. ID numbers</h2>
<p>ID numbers are stored encrypted. Managers see only the last four digits; only the owner can view the full number, and each view is recorded in the activity log.</p>
<h2>5. Who it is shared with</h2>
<p>Only with the service providers we need to run ${n}: our hosting and database providers (Vercel and Neon) and our SMS provider for login codes. WhatsApp messages are not sent by us: the app opens WhatsApp on the user's own phone with the message filled in. Public receipt links show the receipt to anyone who has the link, so share them only with the tenant or parent.</p>
<h2>6. Where it is stored</h2>
<p>Data is stored on ${DATA_LOCATION}, and is encrypted in transit.</p>
<h2>7. How long we keep it</h2>
<p>For as long as the owner's account is active. Payment and charge records are kept unchanged by design, because they are financial records. When an account is closed, we delete its data within 90 days, except where the law requires us to keep it longer.</p>
<h2>8. Children</h2>
<p>Many tenants in student housing are under 18. Owners must obtain the consent of a parent or guardian before entering a minor's details, and should enter only what they need.</p>
<h2>9. Your rights</h2>
<p>You can ask to see, correct or erase personal data about you, or withdraw consent. Tenants and parents can ask the owner of their property directly, or write to us and we will pass the request to the owner. We reply within 30 days.</p>
<h2>10. Grievance Officer</h2>
<p>${esc(LEGAL.grievanceOfficer)}, ${c}, ${esc(LEGAL.address)}. Email: ${esc(LEGAL.email)}. If you are not satisfied with our response, you may approach the Data Protection Board of India.</p>
<h2>11. Changes</h2>
<p>We will post any change to this policy here with a new effective date, and tell owners in the app about significant changes.</p>`,
  );
}
