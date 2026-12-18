import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE, THUMB_MAX_EDGE, variantMaxEdge, type PhotoImageVariant } from "@ajinkyans/core";

// A picture bigger than this is refused before it is decoded. Decoding needs four bytes for every pixel.
const MAX_DIMENSION = 12_000;
const MAX_PIXELS = 40_000_000;

export type Size = { width: number; height: number };

export function dimensionsAllowed(width: number, height: number): boolean {
  return (
    width >= 1 && height >= 1 && width <= MAX_DIMENSION && height <= MAX_DIMENSION && width * height <= MAX_PIXELS
  );
}

// The largest size that fits inside a longest side. A small picture is never enlarged.
export function fittedSize(width: number, height: number, maxEdge: number): Size {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function outputSizes(width: number, height: number) {
  return {
    master: fittedSize(width, height, MASTER_MAX_EDGE),
    display: fittedSize(width, height, DISPLAY_MAX_EDGE),
    thumb: fittedSize(width, height, THUMB_MAX_EDGE),
  };
}

// The saved width and height are the master's. Every other copy's size follows from them, so only one pair is stored.
export function variantSize(
  master: { width: number | null; height: number | null },
  variant: PhotoImageVariant,
): Size | null {
  const { width, height } = master;
  if (width == null || height == null || width < 1 || height < 1) return null;
  return fittedSize(width, height, variantMaxEdge(variant));
}
