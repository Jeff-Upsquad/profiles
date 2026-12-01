// Centralized upload limits.
//
// Images/PDFs are capped at 500 MB; videos get 1 GB so editors can upload
// long-form reels and full-resolution portfolio pieces. Enforced both
// client-side (immediate UX feedback) and server-side (signed URL refuses to
// issue if the requested upload exceeds the limit, and R2 itself rejects the
// PUT if Content-Length is forged).
//
// Note: this only applies to the presigned-URL upload path used by the
// portfolio. The legacy proxied upload at POST /upload/file is still capped
// at 50 MB by the express.raw body parser limit and is kept for small
// images/PDFs where direct-to-R2 isn't worth the round trip.

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
export const MAX_VIDEO_UPLOAD_BYTES = 1024 * 1024 * 1024;

/** Per-file cap for a presigned upload: videos 1 GB, everything else 500 MB. */
export function maxUploadBytesFor(contentType: string): number {
  return contentType.startsWith('video/') ? MAX_VIDEO_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
