// What a HEIC says of itself in its first bytes. The file is made of boxes, one after another and one in another: four bytes of length,
// four letters of name, and what it holds. Nothing in it can be trusted, so nothing here reads past the end of what it was given.

const NAME_AT = 4;
const HEADER = 8;
const BRAND = 4;
/** As much of a file as is needed to tell a HEIC: its first box with some thirty brands. */
export const HEIC_HEAD_BYTES = 128;

const HEVC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx"];
// An AVIF says that it is one first, and "mif1", which only means a picture, after that.
const AVIF_BRANDS = ["avif", "avis"];

const letters = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + BRAND));
const number = (bytes: Uint8Array, at: number, length: number) => bytes.subarray(at, at + length).reduce((sum, byte) => sum * 256 + byte, 0);

/** Whether a file is a HEIC, whatever it is called. */
export function isHeicBytes(bytes: Uint8Array): boolean {
  if (letters(bytes, NAME_AT) !== "ftyp") return false;
  const end = Math.min(number(bytes, 0, BRAND), bytes.length, HEIC_HEAD_BYTES);
  // The first brand, its version, and then the others.
  const brands = [letters(bytes, HEADER)];
  for (let at = HEADER + 2 * BRAND; at + BRAND <= end; at += BRAND) brands.push(letters(bytes, at));
  return !AVIF_BRANDS.includes(brands[0]!) && brands.some((brand) => HEVC_BRANDS.includes(brand));
}

const P3_PRIMARIES = 12;
// As a colour profile writes its name: two bytes for each letter.
const P3_NAME = [..."Display P3"].flatMap((letter) => [0, letter.charCodeAt(0)]);

function find(bytes: Uint8Array, wanted: readonly number[]): number {
  for (let at = bytes.indexOf(wanted[0]!); at >= 0; at = bytes.indexOf(wanted[0]!, at + 1)) {
    if (wanted.every((byte, index) => bytes[at + index] === byte)) return at;
  }
  return -1;
}
const COLOUR_BOX = [..."colr"].map((letter) => letter.charCodeAt(0));

/** Everything but the picture data, in which any bytes at all can turn up. */
function* descriptions(bytes: Uint8Array): Generator<Uint8Array> {
  for (let at = 0; at + HEADER <= bytes.length; ) {
    const size = number(bytes, at, BRAND);
    if (letters(bytes, at + NAME_AT) !== "mdat") yield bytes.subarray(at, at + Math.max(size, HEADER));
    // A length too short for the box's own header is one of the special ones, for a box too big to be a description.
    if (size < HEADER) return;
    at += size;
  }
}

/** Whether the numbers of a HEIC's colours mean the wider colours of an iPhone (Display P3) and not the ordinary ones. */
export function usesDisplayP3(bytes: Uint8Array): boolean {
  for (const part of descriptions(bytes)) {
    const at = find(part, COLOUR_BOX);
    if (at < 0) continue;
    const kind = letters(part, at + BRAND);
    const held = at + 2 * BRAND;
    if (kind === "nclx") return number(part, held, 2) === P3_PRIMARIES;
    return find(part.subarray(held, at - NAME_AT + number(part, Math.max(at - NAME_AT, 0), BRAND)), P3_NAME) >= 0;
  }
  return false;
}
