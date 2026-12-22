import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from '@pgos/shared';

/** Shared by main.ts and the e2e tests so both run the same app. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('v1', { exclude: ['health', 'r/:token', 'terms', 'privacy'] });
  // The phone app needs no CORS; allow it outside production for the Expo web preview.
  if (process.env.NODE_ENV !== 'production') app.enableCors();
  // Photo uploads (POST …/photos) send the image itself as the body; JSON stays at the default parser.
  (app as NestExpressApplication).useBodyParser('raw', { type: [...PHOTO_TYPES], limit: PHOTO_MAX_BYTES });
  app.enableShutdownHooks();
}
