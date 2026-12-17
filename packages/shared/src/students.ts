import { z } from 'zod';
import { indianPhoneSchema } from './listings';

/**
 * Students (website accounts). A student signs in with Google, then completes a short profile
 * (phone, exam, coaching) so PG owners and services can reach them. Platform-level, not org data:
 * one student can ask many PGs. Enquiries sent while signed in are linked to the student.
 */

export const STUDENT_EXAMS = ['JEE', 'NEET', 'FOUNDATION', 'OTHER'] as const;
export type StudentExam = (typeof STUDENT_EXAMS)[number];

export const STUDENT_PROVIDERS = ['GOOGLE', 'DEMO'] as const;
export type StudentProvider = (typeof STUDENT_PROVIDERS)[number];

/** Days a website sign-in lasts without use; each use slides it forward. */
export const STUDENT_SESSION_DAYS = 60;

/** POST /public/students/google — the ID token from Google Identity Services. */
export const studentGoogleLoginSchema = z.object({
  idToken: z.string().min(20).max(4096),
  /** The student accepted the Terms and Privacy Policy on the sign-in page. */
  consent: z.literal(true, { errorMap: () => ({ message: 'CONSENT_REQUIRED' }) }),
});
export type StudentGoogleLoginInput = z.infer<typeof studentGoogleLoginSchema>;

/** POST /public/students/demo — demo environment only (DEMO_MODE=true), no Google account needed. */
export const studentDemoLoginSchema = z.object({
  name: z.string().trim().min(2).max(80),
  consent: z.literal(true, { errorMap: () => ({ message: 'CONSENT_REQUIRED' }) }),
});
export type StudentDemoLoginInput = z.infer<typeof studentDemoLoginSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .default(null);

/** PUT /public/students/me — the profile a student fills after the first sign-in. */
export const studentProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: indianPhoneSchema,
  exam: z.enum(STUDENT_EXAMS).nullable().default(null),
  coaching: optionalText(80),
  city: optionalText(60),
  /** The year of the exam the student is preparing for, e.g. 2027. */
  targetYear: z.number().int().min(2020).max(2040).nullable().default(null),
});
export type StudentProfileInput = z.infer<typeof studentProfileSchema>;

export interface StudentProfile {
  id: string;
  name: string;
  email: string | null;
  photoUrl: string | null;
  phone: string | null;
  exam: StudentExam | null;
  coaching: string | null;
  city: string | null;
  targetYear: number | null;
  provider: StudentProvider;
  /** Phone is still missing: the website asks for it before anything else. */
  needsProfile: boolean;
  createdAt: string;
}

/** A student's profile is complete once they have given a mobile number. */
export const studentNeedsProfile = (s: { phone: string | null }) => !s.phone;

// ── Student portal ("My Kota") ─────────────────────────────────────────────

/**
 * A student's own records at a PG, mess/tiffin or laundry. The owner or partner shares a private
 * link on WhatsApp (to the tenant's or member's own number); the student opens it signed in, which
 * connects it. Typed phone numbers are never trusted to connect anything.
 */
export const STUDENT_LINK_KINDS = ['PG', 'MESS', 'LAUNDRY'] as const;
export type StudentLinkKind = (typeof STUDENT_LINK_KINDS)[number];

/** Days a private connect link stays valid before it is used. */
export const STUDENT_LINK_DAYS = 7;

/** POST /public/students/me/links — claim a private connect link. */
export const studentLinkClaimSchema = z.object({ token: z.string().trim().min(20).max(100) });
export type StudentLinkClaimInput = z.infer<typeof studentLinkClaimSchema>;

/** The WhatsApp text that carries the connect link, in the tenant's or member's language. */
export function studentLinkText(lang: 'en' | 'hi', v: { name: string; business: string; link: string }): string {
  const first = v.name.trim().split(/\s+/)[0] ?? v.name;
  return lang === 'hi'
    ? `नमस्ते ${first}, ${v.business} का अपना हिसाब अब फ़ोन पर देखें: बकाया, रसीदें और बाकी सब। इस लिंक से जुड़ें (7 दिन तक): ${v.link}`
    : `Hi ${first}, see your account with ${v.business} on your phone: dues, receipts and more. Connect with this link (valid 7 days): ${v.link}`;
}

/**
 * upi://pay link that opens any UPI app with the payee and amount filled in. The payment itself is
 * recorded only when the owner or partner enters it; this just saves the student typing.
 */
export function upiPayUrl(v: { upiId: string; payeeName: string; amountPaise: number; note: string }): string {
  const parts: [string, string][] = [['pa', v.upiId], ['pn', v.payeeName], ['cu', 'INR'], ['tn', v.note.slice(0, 50)]];
  if (v.amountPaise > 0) parts.push(['am', (v.amountPaise / 100).toFixed(2)]);
  return `upi://pay?${parts.map(([k, x]) => `${k}=${encodeURIComponent(x)}`).join('&')}`;
}
