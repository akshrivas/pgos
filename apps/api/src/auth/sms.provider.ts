import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsProvider {
  /** May return the code for the public demo (DemoSmsProvider); real providers return nothing. */
  sendOtp(phoneE164: string, code: string): Promise<void | { demoCode: string }>;
}

/** Public demo only (DEMO_MODE=true): no SMS; the app shows the code on screen. */
@Injectable()
export class DemoSmsProvider implements SmsProvider {
  async sendOtp(_phone: string, code: string): Promise<{ demoCode: string }> {
    return { demoCode: code };
  }
}

/** Development only: writes the OTP to the server log. Refused in production by config. */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  private readonly logger = new Logger('ConsoleSms');

  async sendOtp(phone: string, code: string): Promise<void> {
    this.logger.log(`OTP for ${phone}: ${code}`);
  }
}

/** MSG91 OTP (FSD §3 Login). Uses a DLT-approved template configured in MSG91. */
@Injectable()
export class Msg91SmsProvider implements SmsProvider {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const { MSG91_AUTH_KEY, MSG91_TEMPLATE_ID } = this.config;
    if (!MSG91_AUTH_KEY || !MSG91_TEMPLATE_ID) throw new Error('MSG91 is not configured');
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', MSG91_TEMPLATE_ID);
    url.searchParams.set('mobile', phone.replace(/^\+/, ''));
    url.searchParams.set('otp', code);
    const res = await fetch(url, { method: 'POST', headers: { authkey: MSG91_AUTH_KEY } });
    if (!res.ok) throw new Error(`MSG91 responded ${res.status}`);
  }
}
