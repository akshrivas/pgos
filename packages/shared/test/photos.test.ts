import { describe, expect, it } from 'vitest';
import { detectPhotoType } from '../src/photos';

describe('detectPhotoType (photo upload)', () => {
  it('reads JPEG, PNG and WebP from the first bytes', () => {
    expect(detectPhotoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('image/jpeg');
    expect(detectPhotoType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    const webp = new Uint8Array([...'RIFF'].map((c) => c.charCodeAt(0)).concat([1, 2, 3, 4], [...'WEBP'].map((c) => c.charCodeAt(0))));
    expect(detectPhotoType(webp)).toBe('image/webp');
  });
  it('refuses anything else, including a renamed text file or a GIF', () => {
    expect(detectPhotoType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    expect(detectPhotoType(new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(detectPhotoType(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});
