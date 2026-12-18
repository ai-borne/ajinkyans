import exifr from "exifr";
import type { Size } from "./image-sizes";

// The eight values of the EXIF orientation tag. A phone writes one when it saves a photograph, because it stores the
// pixels the way the sensor read them and leaves it to the viewer to turn them.
//   1 upright      2 mirrored left to right   3 turned half way          4 mirrored top to bottom
//   5 mirrored across the main diagonal       6 turned a quarter clockwise
//   7 mirrored across the other diagonal      8 turned a quarter anticlockwise
export const ORIENTATIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

export function isOrientation(value: unknown): value is Orientation {
  return typeof value === "number" && (ORIENTATIONS as readonly number[]).includes(value);
}

// Orientations 5 to 8 turn the picture on its side, so its width and height swap.
export function swapsSides(orientation: Orientation): boolean {
  return orientation >= 5;
}

export function orientedSize(width: number, height: number, orientation: Orientation): Size {
  return swapsSides(orientation) ? { width: height, height: width } : { width, height };
}

// The orientation an uploaded file asks for. A file with none, with a value outside 1 to 8, or that cannot be read as
// a photograph at all is taken as upright: the encoder decides separately whether it is a photograph.
export async function readOrientation(bytes: Uint8Array): Promise<Orientation> {
  try {
    const value: unknown = await exifr.orientation(bytes);
    return isOrientation(value) ? value : 1;
  } catch {
    return 1;
  }
}

// For the pixel at (x, y) of the turned picture, where it was in the stored one. Each is the EXIF standard's table.
type Source = (x: number, y: number, width: number, height: number) => [number, number];
const sourceOf: Record<Orientation, Source> = {
  1: (x, y) => [x, y],
  2: (x, y, w) => [w - 1 - x, y],
  3: (x, y, w, h) => [w - 1 - x, h - 1 - y],
  4: (x, y, _w, h) => [x, h - 1 - y],
  5: (x, y) => [y, x],
  6: (x, y, _w, h) => [y, h - 1 - x],
  7: (x, y, w, h) => [w - 1 - y, h - 1 - x],
  8: (x, y, w) => [w - 1 - y, x],
};

// Turns RGBA pixels the way an orientation says, without changing any pixel's colour. This is exact, which is why the
// lossless master can be turned and turned back. (Photon's own rotate only does arbitrary angles and blurs them.)
export function orientPixels(
  pixels: Uint8Array,
  width: number,
  height: number,
  orientation: Orientation,
): Size & { pixels: Uint8Array } {
  if (pixels.byteLength !== width * height * 4) throw new Error("pixels do not match the stated size");
  const turned = orientedSize(width, height, orientation);
  const output = new Uint8Array(pixels.byteLength);
  // Whole pixels are moved as one 32-bit word. The bytes are copied only if they do not sit on a word boundary.
  const aligned = pixels.byteOffset % 4 === 0 ? pixels : pixels.slice();
  const from = new Uint32Array(aligned.buffer, aligned.byteOffset, width * height);
  const to = new Uint32Array(output.buffer);
  const source = sourceOf[orientation];
  for (let y = 0; y < turned.height; y += 1) {
    for (let x = 0; x < turned.width; x += 1) {
      const [sx, sy] = source(x, y, width, height);
      to[y * turned.width + x] = from[sy * width + sx]!;
    }
  }
  return { pixels: output, ...turned };
}
