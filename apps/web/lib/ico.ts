import { pngSize } from "./png.ts";

// A favicon.ico is a small index followed by the pictures. Modern browsers read PNG pictures inside it, so each size
// is stored as the PNG file itself. Used by the script that draws the brand images.
export function buildIco(images: Array<{ size: number; png: Buffer }>): Buffer {
  if (images.length === 0) throw new Error("an icon file needs at least one picture");
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    if (size < 1 || size > 256) throw new Error(`icon size ${size} is outside 1 to 256`);
    const real = pngSize(png);
    if (real.width !== size || real.height !== size) throw new Error(`picture is ${real.width}x${real.height}, not the ${size} it was listed as`);
    const entry = 6 + index * 16;
    header[entry] = size === 256 ? 0 : size;
    header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.png)]);
}
