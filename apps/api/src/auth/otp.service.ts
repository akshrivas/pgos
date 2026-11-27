import { Inject, Injectable } from '@nestjs/common';
import { OTP_LENGTH, OTP_LOCK_SECONDS, OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS } from '@pgos/shared';
import { ApiError } from '../common/api-error';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { hmac, randomOtp, safeEqualHex } from './crypto';
import { SMS_PROVIDER, type SmsProvider } from './sms.provider';

/** At most this many OTPs per phone per window (FSD §9: rate limits on OTP and login). */
export const OTP_SENDS_PER_WINDOW = 5;
export const OTP_SEND_WINDOW_SECONDS = 60 * 60;
/** Minimum gap between two sends to the same phone. */
export const OTP_RESEND_GAP_SECONDS = 30;

/**
 * FR-1.1: 6-digit OTP, expires in 5 minutes; 5 wrong tries lock the number
 * for 15 minutes. Codes are stored as an HMAC, never in clear.
 */
@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private hash(phone: string, code: string): string {
    return hmac(this.config.OTP_PEPPER, `${phone}:${code}`);
  }

  async send(phone: string, now = new Date()): Promise<{ expiresInSeconds: number; demoCode?: string }> {
    const existing = await this.prisma.otpChallenge.findUnique({ where: { phone } });
    if (existing?.lockedUntil && existing.lockedUntil > now) {
      throw new ApiError('OTP_LOCKED', 'Too many wrong attempts', { retryAt: existing.lockedUntil.toISOString() });
    }

    let sentCount = 0;
    let windowStart = now;
    if (existing && now.getTime() - existing.windowStart.getTime() < OTP_SEND_WINDOW_SECONDS * 1000) {
      sentCount = existing.sentCount;
      windowStart = existing.windowStart;
      const lastSent = existing.updatedAt.getTime();
      if (sentCount > 0 && now.getTime() - lastSent < OTP_RESEND_GAP_SECONDS * 1000) {
        throw new ApiError('OTP_RATE_LIMITED', 'Please wait before requesting another code', {
          retryAfterSeconds: OTP_RESEND_GAP_SECONDS,
        });
      }
    }
    if (sentCount >= OTP_SENDS_PER_WINDOW) {
      throw new ApiError('OTP_RATE_LIMITED', 'Too many codes requested', {
        retryAt: new Date(windowStart.getTime() + OTP_SEND_WINDOW_SECONDS * 1000).toISOString(),
      });
    }

    const code = randomOtp(OTP_LENGTH);
    const data = {
      codeHash: this.hash(phone, code),
      expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
      attempts: 0,
      lockedUntil: null,
      sentCount: sentCount + 1,
      windowStart,
      updatedAt: now,
    };
    await this.prisma.otpChallenge.upsert({ where: { phone }, create: { phone, ...data }, update: data });
    const sent = await this.sms.sendOtp(phone, code);
    return sent ? { expiresInSeconds: OTP_TTL_SECONDS, demoCode: sent.demoCode } : { expiresInSeconds: OTP_TTL_SECONDS };
  }

  /** Throws OTP_* errors; on success the challenge is consumed. */
  async verify(phone: string, code: string, now = new Date()): Promise<void> {
    const challenge = await this.prisma.otpChallenge.findUnique({ where: { phone } });
    if (challenge?.lockedUntil && challenge.lockedUntil > now) {
      throw new ApiError('OTP_LOCKED', 'Too many wrong attempts', { retryAt: challenge.lockedUntil.toISOString() });
    }
    if (!challenge || challenge.codeHash === '' || challenge.expiresAt <= now) {
      throw new ApiError('OTP_EXPIRED', 'Code expired, request a new one');
    }

    if (!safeEqualHex(challenge.codeHash, this.hash(phone, code))) {
      const attempts = challenge.attempts + 1;
      if (attempts >= OTP_MAX_ATTEMPTS) {
        const lockedUntil = new Date(now.getTime() + OTP_LOCK_SECONDS * 1000);
        await this.prisma.otpChallenge.update({
          where: { phone },
          data: { attempts: 0, lockedUntil, codeHash: '', expiresAt: now },
        });
        throw new ApiError('OTP_LOCKED', 'Too many wrong attempts', { retryAt: lockedUntil.toISOString() });
      }
      await this.prisma.otpChallenge.update({ where: { phone }, data: { attempts } });
      throw new ApiError('OTP_INVALID', 'Wrong code', { attemptsLeft: OTP_MAX_ATTEMPTS - attempts });
    }

    // Consume the code but keep the row so the send-rate window survives.
    await this.prisma.otpChallenge.update({
      where: { phone },
      data: { codeHash: '', expiresAt: now, attempts: 0 },
    });
  }
}
