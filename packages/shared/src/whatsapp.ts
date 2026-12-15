import type { Language } from './enums';

/**
 * Template kinds: the logged message kinds plus the parent/guardian versions of the
 * receipt and the reminder (Kota hostels: parents pay and must get receipts).
 */
export const TEMPLATE_KINDS = ['RENT_REMINDER', 'RECEIPT', 'RENT_REMINDER_GUARDIAN', 'RECEIPT_GUARDIAN', 'ABSENCE_GUARDIAN', 'VACANCY_SHARE', 'SETTLEMENT', 'RATING_REQUEST', 'REFERRAL_INVITE', 'REFERRAL_REWARD'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** Who a receipt or reminder goes to. */
export const MESSAGE_RECIPIENTS = ['TENANT', 'GUARDIAN'] as const;
export type MessageRecipient = (typeof MESSAGE_RECIPIENTS)[number];

/**
 * Link-based WhatsApp (FSD §3, §5.10). The app builds the text and opens a
 * wa.me link from the owner's phone; every send is logged in message_log.
 */

/** Normalise an Indian mobile number to E.164 (+91XXXXXXXXXX). Returns null if invalid. */
export function normalizeIndianPhone(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    if (!digits.startsWith('+91')) return null;
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

/** https://wa.me/<number>?text=<encoded>; number without '+'. Without a phone, opens the share picker. */
export function waMeUrl(phoneE164: string | null, text: string): string {
  const base = phoneE164 ? `https://wa.me/${phoneE164.replace(/^\+/, '')}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

/** Replace {placeholder} tokens; unknown placeholders are left as-is so the Owner notices them. */
export function renderTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
  );
}

export const TEMPLATE_PLACEHOLDERS: Record<TemplateKind, readonly string[]> = {
  RENT_REMINDER: ['name', 'amount', 'due_date', 'upi_id', 'pg_name'],
  RECEIPT: ['name', 'amount', 'receipt_no', 'receipt_link', 'balance', 'pg_name'],
  RENT_REMINDER_GUARDIAN: ['guardian_name', 'name', 'amount', 'due_date', 'upi_id', 'pg_name'],
  RECEIPT_GUARDIAN: ['guardian_name', 'name', 'amount', 'receipt_no', 'receipt_link', 'balance', 'pg_name'],
  ABSENCE_GUARDIAN: ['guardian_name', 'name', 'date', 'pg_name', 'phone'],
  VACANCY_SHARE: ['pg_name', 'beds', 'phone', 'address'],
  SETTLEMENT: ['name', 'deposit', 'deductions', 'refund', 'pg_name'],
  RATING_REQUEST: ['name', 'pg_name', 'rating_link'],
  REFERRAL_INVITE: ['name', 'pg_name', 'reward', 'referral_link'],
  REFERRAL_REWARD: ['name', 'friend_name', 'reward', 'pg_name'],
};

/** Default templates (FR-10.5: the Owner can edit them). Tenant messages default to Hindi (FR-10.1). */
export const DEFAULT_TEMPLATES: Record<TemplateKind, Record<Language, string>> = {
  RENT_REMINDER: {
    hi: 'नमस्ते {name}, {pg_name} का किराया {amount} {due_date} को देय है। कृपया UPI से भुगतान करें: {upi_id}। धन्यवाद!',
    en: 'Hi {name}, your rent of {amount} at {pg_name} is due on {due_date}. Please pay by UPI to {upi_id}. Thank you!',
  },
  RECEIPT: {
    hi: 'नमस्ते {name}, {pg_name} में {amount} का भुगतान मिला। रसीद नं. {receipt_no}: {receipt_link}। बाकी राशि: {balance}।',
    en: 'Hi {name}, we received {amount} at {pg_name}. Receipt {receipt_no}: {receipt_link}. Balance: {balance}.',
  },
  RENT_REMINDER_GUARDIAN: {
    hi: 'नमस्ते {guardian_name}, {pg_name} में {name} का किराया {amount} {due_date} को देय है। कृपया UPI से भुगतान करें: {upi_id}। धन्यवाद!',
    en: 'Hello {guardian_name}, the rent of {amount} for {name} at {pg_name} is due on {due_date}. Please pay by UPI to {upi_id}. Thank you!',
  },
  RECEIPT_GUARDIAN: {
    hi: 'नमस्ते {guardian_name}, {pg_name} में {name} के लिए {amount} का भुगतान मिला। रसीद नं. {receipt_no}: {receipt_link}। बाकी राशि: {balance}।',
    en: 'Hello {guardian_name}, we received {amount} for {name} at {pg_name}. Receipt {receipt_no}: {receipt_link}. Balance: {balance}.',
  },
  ABSENCE_GUARDIAN: {
    hi: 'नमस्ते {guardian_name}, {date} की हाज़िरी में {name} {pg_name} में उपस्थित नहीं थे। कृपया हमें {phone} पर बताएं।',
    en: 'Hello {guardian_name}, {name} was not present at {pg_name} at roll call on {date}. Please let us know on {phone}.',
  },
  VACANCY_SHARE: {
    hi: '{pg_name} में बेड खाली हैं:\n{beds}\nपता: {address}\nसंपर्क करें: {phone}',
    en: 'Beds available at {pg_name}:\n{beds}\nAddress: {address}\nCall: {phone}',
  },
  SETTLEMENT: {
    hi: 'नमस्ते {name}, {pg_name} का हिसाब: जमा राशि {deposit}, कटौती {deductions}, वापसी {refund}। धन्यवाद!',
    en: 'Hi {name}, your settlement at {pg_name}: deposit {deposit}, deductions {deductions}, refund {refund}. Thank you!',
  },
  RATING_REQUEST: {
    hi: 'नमस्ते {name}, {pg_name} में आपका अनुभव कैसा रहा? 1 मिनट में रेटिंग दें, इससे दूसरे छात्रों को सही PG चुनने में मदद मिलेगी: {rating_link}',
    en: 'Hi {name}, how is your stay at {pg_name}? Please rate it in 1 minute. It helps other students choose the right PG: {rating_link}',
  },
  REFERRAL_INVITE: {
    hi: 'नमस्ते {name}, अपने दोस्तों को {pg_name} बुलाइए! जो दोस्त इस लिंक से पूछकर यहाँ रहने आएगा, उसके लिए आपके किराए में {reward} की छूट मिलेगी। लिंक शेयर करें: {referral_link}',
    en: 'Hi {name}, invite your friends to {pg_name}! When a friend asks through this link and moves in, you get {reward} off your rent. Share it: {referral_link}',
  },
  REFERRAL_REWARD: {
    hi: 'नमस्ते {name}, आपके दोस्त {friend_name} {pg_name} में आ गए हैं। धन्यवाद! आपके किराए में {reward} की छूट जोड़ दी गई है।',
    en: 'Hi {name}, your friend {friend_name} has moved in to {pg_name}. Thank you! {reward} has been taken off your rent.',
  },
};

export function templateFor(
  kind: TemplateKind,
  language: Language,
  overrides: Record<string, string> = {},
): string {
  return overrides[`${kind}.${language}`] ?? DEFAULT_TEMPLATES[kind][language];
}

export interface VacantBedLine {
  room: string;
  bed: string | null;
  sharing: number;
  rentText: string;
  amenities: readonly string[];
  /** e.g. "from 5 Dec" for beds on notice (FR-3.7). */
  availableFrom?: string | null;
}

/** Bullet list for the vacancy share message (FR-10.3). */
export function vacantBedLines(beds: readonly VacantBedLine[], language: Language): string {
  const sharingWord = language === 'hi' ? 'शेयरिंग' : 'sharing';
  return beds
    .map((b) => {
      const where = b.bed ? `${b.room}-${b.bed}` : b.room;
      const extras = b.amenities.length ? ` (${b.amenities.join(', ')})` : '';
      const when = b.availableFrom ? ` – ${b.availableFrom}` : '';
      return `• ${where}: ${b.sharing} ${sharingWord}, ${b.rentText}${extras}${when}`;
    })
    .join('\n');
}

/** Placeholders used in a template that the kind does not support (FR-10.5 editor check). */
export function unknownPlaceholders(kind: TemplateKind, text: string): string[] {
  const allowed = new Set(TEMPLATE_PLACEHOLDERS[kind]);
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].filter((p) => !allowed.has(p));
}

/** The template kind for a receipt or reminder sent to the tenant or to their parent. */
export function templateKindFor(kind: 'RECEIPT' | 'RENT_REMINDER', to: MessageRecipient): TemplateKind {
  return to === 'GUARDIAN' ? (kind === 'RECEIPT' ? 'RECEIPT_GUARDIAN' : 'RENT_REMINDER_GUARDIAN') : kind;
}

/** How a parent is addressed when no name was entered. */
export function guardianSalutation(name: string | null | undefined, language: Language): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  return language === 'hi' ? 'अभिभावक जी' : 'Sir/Madam';
}

/** Sample values for the template preview. */
export const TEMPLATE_SAMPLE: Record<string, string> = {
  guardian_name: 'Suresh Kumar',
  date: '4 Dec 2026',
  name: 'Ravi',
  amount: '₹7,000',
  due_date: '5 Dec 2026',
  upi_id: 'owner@okaxis',
  pg_name: 'Sai Shree PG',
  receipt_no: 'SSP-000123',
  receipt_link: 'https://pgos.app/r/abc123',
  balance: '₹0',
  beds: '• 101-A: 2 sharing, ₹7,000',
  phone: '+91 98765 43210',
  address: 'MG Road, Pune',
  deposit: '₹7,000',
  deductions: '₹2,000',
  refund: '₹5,000',
  rating_link: 'https://kotanest.in/rate/abc123',
  reward: '₹500',
  referral_link: 'https://kotanest.in/r/K7MQ2XPA',
  friend_name: 'Aman',
};
