import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../config';

/**
 * ID numbers are encrypted at rest with AES-256-GCM (FSD §9 ID documents).
 * Stored as base64(iv ‖ auth tag ‖ ciphertext) with a version prefix so the
 * key can be rotated later. Production requires ID_ENCRYPTION_KEY; dev and
 * tests derive a throwaway key.
 */
@Injectable()
export class IdCryptoService {
  private readonly key: Buffer;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    if (config.ID_ENCRYPTION_KEY) {
      this.key = Buffer.from(config.ID_ENCRYPTION_KEY, 'base64');
      if (this.key.length !== 32) throw new Error('ID_ENCRYPTION_KEY must be 32 bytes, base64');
    } else {
      this.key = createHash('sha256').update(`dev-id-key:${config.JWT_ACCESS_SECRET}`).digest();
    }
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return `v1:${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')}`;
  }

  decrypt(stored: string): string {
    const raw = Buffer.from(stored.replace(/^v1:/, ''), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }
}
