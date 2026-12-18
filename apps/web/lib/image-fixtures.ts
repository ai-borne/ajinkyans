import { PhotonImage } from "@cf-wasm/photon/node";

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
