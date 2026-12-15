import { z } from 'zod';

/**
 * Environment configuration, validated once at startup. Development and tests
 * get safe placeholder secrets; production refuses to start without real ones.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_PEPPER: z.string().min(32),
  OTP_PEPPER: z.string().min(32),
  SMS_PROVIDER: z.enum(['console', 'msg91', 'demo']).default('console'),
  /** Public demo: the OTP is returned to the app instead of sent by SMS. Never for real data. */
  DEMO_MODE: z.enum(['true', 'false']).default('false'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  /** 32-byte key, base64, for AES-256-GCM ID number encryption (FSD §9). */
  ID_ENCRYPTION_KEY: z.string().optional(),
  /** Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` to the daily job. */
  CRON_SECRET: z.string().min(16).optional(),
  /** Platform admins (review listings and partners): comma-separated phones, e.g. "9876543210,+919812345678". */
  PLATFORM_ADMIN_PHONES: z.string().default(''),
  /** Google sign-in for students: OAuth client ids whose ID tokens are accepted (comma-separated). Empty = off. */
  GOOGLE_CLIENT_IDS: z.string().default(''),
  /** The student website (rating links point there), e.g. https://pgos-web.vercel.app. Falls back to PUBLIC_BASE_URL. */
  SITE_URL: z.string().url().optional(),
});

export type AppConfig = z.infer<typeof schema>;

const DEV_SECRET = 'dev-only-secret-do-not-use-in-production-0000';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProd = env.NODE_ENV === 'production';
  const withDefaults = isProd
    ? env
    : {
        JWT_ACCESS_SECRET: DEV_SECRET,
        JWT_REFRESH_PEPPER: DEV_SECRET,
        OTP_PEPPER: DEV_SECRET,
        ...env,
      };
  const config = schema.parse(withDefaults);
  if (isProd && config.SMS_PROVIDER === 'console') {
    throw new Error('SMS_PROVIDER=console is not allowed in production');
  }
  if (isProd && !config.ID_ENCRYPTION_KEY) {
    throw new Error('ID_ENCRYPTION_KEY is required in production');
  }
  if (config.SMS_PROVIDER === 'demo' && config.DEMO_MODE !== 'true') {
    throw new Error('SMS_PROVIDER=demo requires DEMO_MODE=true');
  }
  return config;
}

export const APP_CONFIG = Symbol('APP_CONFIG');
