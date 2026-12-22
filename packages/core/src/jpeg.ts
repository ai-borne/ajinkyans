import type { Size } from "./image-sizes";

// Reads a JPEG's structure without decoding its picture, so it costs a Worker a few milliseconds at most. It answers two
// things: is this a plain, whole JPEG and how big is it, and what are its bytes without anything that is not picture.

const PREFIX = 0xff;
const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
const JFIF_BLOCK = 0xe0;
const ADOBE_BLOCK = 0xee;
const COMMENT = 0xfe;
// Baseline, extended and progressive: the kinds every browser shows.
const FRAMES = new Set([0xc0, 0xc1, 0xc2]);
// Huffman tables, quantisation tables, restart interval.
const TABLES = new Set([0xc4, 0xdb, 0xdd]);

// The usual lengths of the two app blocks that say how colours are stored. A longer one carries something else as well.
const JFIF_LENGTH = 16;
const ADOBE_LENGTH = 14;
const BITS = 8;
// Grey, or red, green and blue. Print colour (four parts) shows wrongly in browsers.
const COLOUR_PARTS = new Set([1, 3]);
// A progressive picture has about ten scans. Hundreds are only used to make a viewer slow.
const MAX_SCANS = 32;

export type CleanJpeg = Size & { bytes: Uint8Array };

type Range = { from: number; to: number };

const u16 = (bytes: Uint8Array, at: number): number => (bytes[at]! << 8) | bytes[at + 1]!;
const isAppBlock = (marker: number): boolean => marker >= 0xe0 && marker <= 0xef;
const isRestart = (marker: number): boolean => marker >= 0xd0 && marker <= 0xd7;

// The size a frame header gives, or null when it is not one we store. `at` is where its length starts.
function frameSize(bytes: Uint8Array, at: number, length: number): Size | null {
  if (length < 8) return null;
  const height = u16(bytes, at + 3);
  const width = u16(bytes, at + 5);
  const parts = bytes[at + 7]!;
  const plain = bytes[at + 2] === BITS && COLOUR_PARTS.has(parts) && length === 8 + 3 * parts;
  return plain && width > 0 && height > 0 ? { width, height } : null;
}

// Where the picture data after a scan header stops: at the next real marker. -1 when the file ends first.
function scanEnd(bytes: Uint8Array, from: number): number {
  let at = from;
  for (;;) {
    at = bytes.indexOf(PREFIX, at);
    if (at < 0 || at + 1 >= bytes.length) return -1;
    const next = bytes[at + 1]!;
    if (next === 0 || isRestart(next)) at += 2;
    else if (next === PREFIX) at += 1;
    else return at;
  }
}

function join(bytes: Uint8Array, ranges: readonly Range[]): Uint8Array {
  const total = ranges.reduce((sum, range) => sum + range.to - range.from, 0);
  if (total === bytes.length) return bytes;
  const joined = new Uint8Array(total);
  let at = 0;
  for (const { from, to } of ranges) {
    joined.set(bytes.subarray(from, to), at);
    at += to - from;
  }
  return joined;
}

// A block that is picture is kept. App blocks (EXIF with its place, camera and turn, XMP, profiles, hidden files) and
// comments are left out, except the two short ones that say how the colours are stored. Any other block is refused.
function blockRule(marker: number, length: number): "keep" | "drop" | "refuse" {
  if (FRAMES.has(marker) || TABLES.has(marker) || marker === SCAN) return "keep";
  if (marker === JFIF_BLOCK && length === JFIF_LENGTH) return "keep";
  if (marker === ADOBE_BLOCK && length === ADOBE_LENGTH) return "keep";
  return isAppBlock(marker) || marker === COMMENT ? "drop" : "refuse";
}

// Null for anything that is not a plain, whole JPEG. Whatever follows the end of the picture is left out.
export function cleanJpeg(bytes: Uint8Array): CleanJpeg | null {
  if (bytes[0] !== PREFIX || bytes[1] !== START) return null;
  const kept: Range[] = [{ from: 0, to: 2 }];
  let size: Size | null = null;
  let scans = 0;
  let at = 2;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== PREFIX) return null;
    const marker = bytes[at + 1]!;
    if (marker === END) {
      if (!size || scans === 0) return null;
      kept.push({ from: at, to: at + 2 });
      return { ...size, bytes: join(bytes, kept) };
    }
    if (at + 4 > bytes.length) return null;
    const length = u16(bytes, at + 2);
    const rule = blockRule(marker, length);
    let next = at + 2 + length;
    if (rule === "refuse" || length < 2 || next > bytes.length) return null;
    if (FRAMES.has(marker)) {
      // A second frame could give a viewer a different size from the one checked here.
      if (size) return null;
      size = frameSize(bytes, at + 2, length);
      if (!size) return null;
    }
    if (marker === SCAN) {
      scans += 1;
      if (!size || scans > MAX_SCANS) return null;
      next = scanEnd(bytes, next);
      if (next < 0) return null;
    }
    if (rule === "keep") kept.push({ from: at, to: next });
    at = next;
  }
  return null;
}
