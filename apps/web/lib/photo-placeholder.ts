// The soft colour a photograph's tile shows while its picture loads. It is chosen from the photograph's id alone and is
// a plain colour from the design tokens, never a shrunken copy of the photograph, so a tile can reveal nothing of a
// photograph before the picture itself is allowed to load.

export const PLACEHOLDER_TONES = [
  "placeholder-1",
  "placeholder-2",
  "placeholder-3",
  "placeholder-4",
  "placeholder-5",
] as const;

export type PlaceholderTone = (typeof PLACEHOLDER_TONES)[number];

// FNV-1a over the id's characters: small, stable across runs and browsers, and spreads ids evenly.
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

export function placeholderTone(id: string): PlaceholderTone {
  return PLACEHOLDER_TONES[hash(id) % PLACEHOLDER_TONES.length] as PlaceholderTone;
}
