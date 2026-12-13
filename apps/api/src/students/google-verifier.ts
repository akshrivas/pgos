import { Inject, Injectable } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { ApiError } from '../common/api-error';
import { APP_CONFIG, type AppConfig } from '../config';

export interface GoogleIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

export interface GoogleVerifier {
  /** Client ids are configured: the website can show the Google button. */
  readonly enabled: boolean;
  verify(idToken: string): Promise<GoogleIdentity>;
}

export const GOOGLE_VERIFIER = Symbol('GOOGLE_VERIFIER');

/**
 * Checks a Google Identity Services ID token: Google's signature (keys fetched from
 * www.googleapis.com and cached), expiry, issuer, and that it was issued for one of our client ids.
 */
@Injectable()
export class GoogleIdTokenVerifier implements GoogleVerifier {
  private readonly audiences: string[];
  private readonly client = new OAuth2Client();

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.audiences = config.GOOGLE_CLIENT_IDS.split(',').map((s) => s.trim()).filter(Boolean);
  }

  get enabled(): boolean {
    return this.audiences.length > 0;
  }

  async verify(idToken: string): Promise<GoogleIdentity> {
    if (!this.enabled) throw new ApiError('STUDENT_LOGIN_UNAVAILABLE', 'Google sign-in is not set up');
    let payload;
    try {
      payload = (await this.client.verifyIdToken({ idToken, audience: this.audiences })).getPayload();
    } catch {
      throw new ApiError('GOOGLE_TOKEN_INVALID', 'Google sign-in failed, please try again');
    }
    if (!payload?.sub) throw new ApiError('GOOGLE_TOKEN_INVALID', 'Google sign-in failed, please try again');
    return {
      sub: payload.sub,
      email: payload.email ?? null,
      emailVerified: payload.email_verified === true,
      name: payload.name ?? null,
      picture: payload.picture ?? null,
    };
  }
}
