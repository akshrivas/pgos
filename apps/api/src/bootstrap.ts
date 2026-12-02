import type { INestApplication } from '@nestjs/common';

/** Shared by main.ts and the e2e tests so both run the same app. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('v1', { exclude: ['health', 'r/:token', 'terms', 'privacy'] });
  // The phone app needs no CORS; allow it outside production for the Expo web preview.
  if (process.env.NODE_ENV !== 'production') app.enableCors();
  app.enableShutdownHooks();
}
