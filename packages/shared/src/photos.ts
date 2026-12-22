/**
 * Photo upload rules (listings and partner pages). The app shrinks a photo to about 1600 px
 * JPEG before sending; the API checks the bytes really are an image of an allowed type.
 */
export const PHOTO_MAX_BYTES = 4_000_000; // under Vercel's 4.5 MB request limit
export const PHOTO_MAX_COUNT = 12;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

/** The image type from the first bytes (magic numbers), or null when it is not a JPEG, PNG or WebP. */
export function detectPhotoType(b: Uint8Array): PhotoType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 12 && String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!) === 'RIFF' && String.fromCharCode(b[8]!, b[9]!, b[10]!, b[11]!) === 'WEBP') return 'image/webp';
  return null;
}

export const PHOTO_EXT: Record<PhotoType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
