import { SHRINK_EDGES, SHRINK_QUALITIES } from "@ajinkyans/core";

export type ShrinkAttempt = { width: number; height: number; quality: number };

const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);
const SHRINKABLE_TYPES = new Set(["image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/webp", ...HEIC_TYPES]);
const HEIC_NAME = /\.(heic|heif)$/i;
const SHRINKABLE_NAME = /\.(jpe?g|png|webp|heic|heif)$/i;

type NamedFile = { name: string; type: string };

export function isHeicUpload(file: NamedFile): boolean {
  return HEIC_TYPES.has(file.type.toLowerCase()) || HEIC_NAME.test(file.name);
}

// Decides only whether the phone may try to shrink a file. The server still checks the real bytes.
export function isShrinkable(file: NamedFile): boolean {
  const type = file.type.trim().toLowerCase();
  if (type) return SHRINKABLE_TYPES.has(type);
  return SHRINKABLE_NAME.test(file.name);
}

function usable(value: number): boolean {
  return Number.isFinite(value) && value >= 1;
}

// Sizes and qualities to try, best first. The first is the archive master size at the best quality.
export function shrinkAttempts(width: number, height: number): ShrinkAttempt[] {
  if (!usable(width) || !usable(height)) return [];
  const longest = Math.max(width, height);
  const first = Math.min(longest, SHRINK_EDGES[0]);
  const edges = [first, ...SHRINK_EDGES.slice(1).filter((edge) => edge < first)];
  return edges.flatMap((edge) => {
    const scale = edge / longest;
    const size = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    return SHRINK_QUALITIES.map((quality) => ({ ...size, quality }));
  });
}
