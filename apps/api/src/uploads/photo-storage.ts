import { Global, Injectable, Module } from '@nestjs/common';
import { PHOTO_EXT, PHOTO_MAX_BYTES, detectPhotoType } from '@pgos/shared';
import { put } from '@vercel/blob';
import { ApiError } from '../common/api-error';

/**
 * Stores listing and partner photos in Vercel Blob (public URLs) and returns the HTTPS link,
 * which then goes into `photos[]` like a pasted link. Needs BLOB_READ_WRITE_TOKEN; without it
 * uploads answer UPLOAD_UNAVAILABLE and the app falls back to pasting links.
 */
@Injectable()
export class PhotoStorage {
  get enabled(): boolean {
    return !!process.env.BLOB_READ_WRITE_TOKEN;
  }

  /** `folder` is e.g. `listings/<propertyId>`; the caller has already checked access to it. */
  async savePhoto(folder: string, body: unknown): Promise<{ url: string }> {
    if (!this.enabled) throw new ApiError('UPLOAD_UNAVAILABLE', 'Photo upload is not configured');
    if (!Buffer.isBuffer(body) || body.length === 0) throw new ApiError('UPLOAD_INVALID', 'Send the photo as the request body (image/jpeg, image/png or image/webp)');
    if (body.length > PHOTO_MAX_BYTES) throw new ApiError('UPLOAD_INVALID', 'Photo is too large');
    const type = detectPhotoType(body);
    if (!type) throw new ApiError('UPLOAD_INVALID', 'Not a JPEG, PNG or WebP image');
    const blob = await this.put(`${folder}/photo.${PHOTO_EXT[type]}`, body, type);
    return { url: blob };
  }

  /** Overridden in tests. */
  protected async put(path: string, body: Buffer, contentType: string): Promise<string> {
    const r = await put(path, body, { access: 'public', contentType, addRandomSuffix: true, token: process.env.BLOB_READ_WRITE_TOKEN });
    return r.url;
  }
}

@Global()
@Module({ providers: [PhotoStorage], exports: [PhotoStorage] })
export class UploadsModule {}
