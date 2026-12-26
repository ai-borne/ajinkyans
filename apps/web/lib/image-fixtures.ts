import { PhotonImage } from "@cf-wasm/photon/node";
import type { Orientation } from "./image-orientation.ts";

// Small generated pictures that look a little like photographs: smooth light, a few edges and fine grain.
// They are made from a fixed seed, so every run measures the same bytes.
export const sampleSpecs = [
  { name: "wide group", width: 2400, height: 1800, seed: 3 },
  { name: "tall portrait", width: 1800, height: 2400, seed: 5 },
  { name: "panorama", width: 3000, height: 1400, seed: 9 },
] as const;

export function samplePixels(width: number, height: number, seed: number): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  let state = seed;
  const grain = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return (state / 2 ** 32) * 10;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const light = 128 + 70 * Math.sin(x / (40 + (seed % 7))) * Math.cos(y / 55) + 30 * Math.sin((x + y) / 17);
      const edge = (x + seed * 31) % 400 < 6 ? 40 : 0;
      pixels[at] = light + edge + grain();
      pixels[at + 1] = light * 0.8 + grain();
      pixels[at + 2] = 255 - light + grain();
      pixels[at + 3] = 255;
    }
  }
  return pixels;
}

export function samplePhotonImage(spec: { width: number; height: number; seed: number }): PhotonImage {
  return new PhotonImage(samplePixels(spec.width, spec.height, spec.seed), spec.width, spec.height);
}

// The same picture as a PNG file, which is what a phone upload looks like to the server.
export function samplePng(spec: { width: number; height: number; seed: number }): Uint8Array {
  const image = samplePhotonImage(spec);
  try {
    return image.get_bytes();
  } finally {
    image.free();
  }
}

// A picture with a different colour in each quarter, so a test can tell which way up it is.
export const quarterColors = {
  red: [255, 0, 0],
  green: [0, 255, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
} as const;
export type QuarterColor = keyof typeof quarterColors;
// Top left, top right, bottom left, bottom right.
export type Quarters = readonly [QuarterColor, QuarterColor, QuarterColor, QuarterColor];

export function quarterPixels(width: number, height: number): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  const order: Quarters = ["red", "green", "blue", "yellow"];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const quarter = order[(y < height / 2 ? 0 : 2) + (x < width / 2 ? 0 : 1)]!;
      pixels.set([...quarterColors[quarter], 255], (y * width + x) * 4);
    }
  }
  return pixels;
}

function nearestColor(red: number, green: number, blue: number): QuarterColor {
  const distance = (color: readonly number[]) =>
    (color[0]! - red) ** 2 + (color[1]! - green) ** 2 + (color[2]! - blue) ** 2;
  const names = Object.keys(quarterColors) as QuarterColor[];
  return names.reduce((best, name) => (distance(quarterColors[name]) < distance(quarterColors[best]) ? name : best));
}

/** The colour in the middle of a stored picture's top left quarter, as it is written. */
export function topLeftColor(bytes: Uint8Array): number[] {
  const image = PhotonImage.new_from_byteslice(bytes);
  try {
    const start = (Math.floor(image.get_height() / 4) * image.get_width() + Math.floor(image.get_width() / 4)) * 4;
    return [...image.get_raw_pixels().slice(start, start + 3)];
  } finally {
    image.free();
  }
}

// Which colour sits in each quarter of a stored picture (any format), and how big the picture is.
export function readQuarters(bytes: Uint8Array): { quarters: Quarters; width: number; height: number } {
  const image = PhotonImage.new_from_byteslice(bytes);
  try {
    const width = image.get_width();
    const height = image.get_height();
    const pixels = image.get_raw_pixels();
    const at = (x: number, y: number) => {
      const start = (Math.floor(y) * width + Math.floor(x)) * 4;
      return nearestColor(pixels[start]!, pixels[start + 1]!, pixels[start + 2]!);
    };
    const quarters: Quarters = [
      at(width / 4, height / 4),
      at((3 * width) / 4, height / 4),
      at(width / 4, (3 * height) / 4),
      at((3 * width) / 4, (3 * height) / 4),
    ];
    return { quarters, width, height };
  } finally {
    image.free();
  }
}

// The quarter picture as the file a phone saves: a JPEG, or a lossless WebP like the stored masters.
export function quarterFile(width: number, height: number, format: "jpeg" | "webp"): Uint8Array {
  const image = new PhotonImage(quarterPixels(width, height), width, height);
  try {
    return format === "jpeg" ? image.get_bytes_jpeg(95) : image.get_bytes_webp();
  } finally {
    image.free();
  }
}

// The picture as a JPEG that has an EXIF block holding only the orientation tag, put right after the start marker.
export function withExifOrientation(jpeg: Uint8Array, orientation: number): Uint8Array {
  const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const length = exif.length + 2;
  const segment = [0xff, 0xe1, length >> 8, length & 0xff, ...exif];
  const out = new Uint8Array(jpeg.length + segment.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(segment, 2);
  out.set(jpeg.subarray(2), 2 + segment.length);
  return out;
}

// The colours that end up in the top left, top right, bottom left and bottom right of an upright picture, when the
// phone saved a picture whose quarters read red, green / blue, yellow and tagged it with this orientation.
// Written out by hand from the EXIF standard, not taken from the code under test.
export const upright: Record<Orientation, { quarters: Quarters; turned: boolean }> = {
  1: { quarters: ["red", "green", "blue", "yellow"], turned: false },
  2: { quarters: ["green", "red", "yellow", "blue"], turned: false },
  3: { quarters: ["yellow", "blue", "green", "red"], turned: false },
  4: { quarters: ["blue", "yellow", "red", "green"], turned: false },
  5: { quarters: ["red", "blue", "green", "yellow"], turned: true },
  6: { quarters: ["blue", "red", "yellow", "green"], turned: true },
  7: { quarters: ["yellow", "green", "blue", "red"], turned: true },
  8: { quarters: ["green", "yellow", "red", "blue"], turned: true },
};
