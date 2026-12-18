import { inflateSync } from "node:zlib";

// A small PNG reader for the tests that check the app's own pictures (sharing image, icons): size, and the pixels
// themselves, so "is it blank" can be answered. It reads the colour types the build makes (RGB and RGBA, 8 bits, not
// interlaced) and says so plainly for anything else. Node only: it is a test tool, never part of the app.

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export type Png = { width: number; height: number; channels: 3 | 4; pixels: Uint8Array };

function assertPng(file: Buffer) {
  if (file.length < 33 || SIGNATURE.some((byte, i) => file[i] !== byte)) throw new Error("not a PNG file");
}

export function pngSize(file: Buffer): { width: number; height: number } {
  assertPng(file);
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function dataChunks(file: Buffer): Buffer {
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(file.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  return Buffer.concat(parts);
}

export function decodePng(file: Buffer): Png {
  assertPng(file);
  const { width, height } = pngSize(file);
  const depth = file[24];
  const colourType = file[25];
  if (depth !== 8 || (colourType !== 2 && colourType !== 6)) throw new Error(`unsupported PNG: ${depth}-bit colour type ${colourType}`);
  if (file[28] !== 0) throw new Error("unsupported PNG: interlaced");
  const channels = colourType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(dataChunks(file));
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] as number;
    for (let i = 0; i < stride; i++) {
      const value = raw[y * (stride + 1) + 1 + i] as number;
      const left = i >= channels ? (pixels[y * stride + i - channels] as number) : 0;
      const up = y > 0 ? (pixels[(y - 1) * stride + i] as number) : 0;
      const upLeft = y > 0 && i >= channels ? (pixels[(y - 1) * stride + i - channels] as number) : 0;
      const predictor = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, upLeft)][filter];
      if (predictor === undefined) throw new Error(`unsupported PNG: filter ${filter}`);
      pixels[y * stride + i] = (value + predictor) & 255;
    }
  }
  return { width, height, channels, pixels };
}

export function distinctColours(png: Png): number {
  const seen = new Set<number>();
  for (let at = 0; at < png.pixels.length; at += png.channels) {
    seen.add(((png.pixels[at] as number) << 16) | ((png.pixels[at + 1] as number) << 8) | (png.pixels[at + 2] as number));
  }
  return seen.size;
}
