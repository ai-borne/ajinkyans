import { isPhotoFile } from "@ajinkyans/core";

// The kinds of file the picker offers. A dropped file is held to the same kinds, so both ways in follow one rule.
// The server still checks the real bytes of every file; this only keeps obvious non-photographs out of the list.
export const UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

export function splitPhotos<T extends { name: string; type: string }>(files: readonly T[]): { photos: T[]; skipped: number } {
  const photos = files.filter((file) => isPhotoFile(file));
  return { photos, skipped: files.length - photos.length };
}
