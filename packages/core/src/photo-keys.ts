import type { PhotoCopies } from "./photo-copies";

// Where a photograph's files are kept, built from its id alone. This is the one place the names are written: the app
// stores and serves by them, and the database's photos_*_key rules accept nothing else (master-key.integration.test.ts
// puts these through every migration).
export function photoObjectKeys(id: string): PhotoCopies<string> {
  return {
    thumb: `photos/${id}/thumb.jpg`,
    display: `photos/${id}/display.jpg`,
    master: `photos/${id}/master.jpg`,
  };
}

// Photographs saved before the display copy became a JPEG keep their lossless WebP display file.
export function legacyDisplayKey(id: string): string {
  return `photos/${id}/display.webp`;
}

// Photographs saved before the master became a high-quality JPEG keep their lossless WebP master.
export function legacyMasterKey(id: string): string {
  return `photos/${id}/master.webp`;
}
