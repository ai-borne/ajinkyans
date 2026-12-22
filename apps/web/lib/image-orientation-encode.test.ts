import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PhotonImage } from "@cf-wasm/photon/node";
import { reorientPhoto } from "./image-encode.ts";
import {
  quarterFile,
  readQuarters,
  samplePhotonImage,
  upright,
} from "./image-fixtures.ts";
import { ORIENTATIONS, orientPixels, type Orientation } from "./image-orientation.ts";

const WIDE = { width: 64, height: 32 };
const sizeFor = (orientation: Orientation) =>
  upright[orientation].turned ? { width: WIDE.height, height: WIDE.width } : WIDE;

function pixelsOf(bytes: Uint8Array) {
  const image = PhotonImage.new_from_byteslice(bytes);
  try {
    return { pixels: image.get_raw_pixels(), width: image.get_width(), height: image.get_height() };
  } finally {
    image.free();
  }
}

const isJpegFile = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isWebpFile = (bytes: Uint8Array) =>
  new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP";

describe("remaking every copy from a stored JPEG master that was saved sideways", () => {
  const sideways = quarterFile(WIDE.width, WIDE.height, "jpeg");

  for (const orientation of ORIENTATIONS) {
    it(`turns it as orientation ${orientation} says and stores the new master as a JPEG again`, () => {
      const made = reorientPhoto(sideways, orientation, "jpeg");
      assert.ok(isJpegFile(made.master));
      for (const copy of [made.master, made.display, made.thumb]) {
        const read = readQuarters(copy);
        assert.deepEqual(read.quarters, upright[orientation].quarters);
        assert.deepEqual({ width: read.width, height: read.height }, sizeFor(orientation));
      }
    });
  }

  it("keeps a master saved the old way as a lossless WebP, because it is written back under the name it has", () => {
    const made = reorientPhoto(quarterFile(WIDE.width, WIDE.height, "webp"), 6, "webp");
    assert.ok(isWebpFile(made.master));
    assert.ok(isJpegFile(made.display) && isJpegFile(made.thumb));
  });
});

describe("remaking every copy from a stored master that was saved sideways", () => {
  const sideways = quarterFile(WIDE.width, WIDE.height, "webp");

  for (const orientation of ORIENTATIONS) {
    it(`turns it as orientation ${orientation} says, in the master and in both small copies`, () => {
      const made = reorientPhoto(sideways, orientation, "webp");
      for (const copy of [made.master, made.display, made.thumb]) {
        const read = readQuarters(copy);
        assert.deepEqual(read.quarters, upright[orientation].quarters);
        assert.deepEqual({ width: read.width, height: read.height }, sizeFor(orientation));
      }
      assert.deepEqual({ width: made.width, height: made.height }, sizeFor(orientation));
    });
  }

  it("changes no pixel of the lossless master but their places", () => {
    const original = samplePhotonImage({ width: 400, height: 300, seed: 5 });
    const master = original.get_bytes_webp();
    original.free();
    const before = pixelsOf(master);
    for (const orientation of ORIENTATIONS) {
      const after = pixelsOf(reorientPhoto(master, orientation, "webp").master);
      const wanted = orientPixels(before.pixels, before.width, before.height, orientation);
      assert.deepEqual({ width: after.width, height: after.height }, { width: wanted.width, height: wanted.height });
      assert.ok(Buffer.from(after.pixels).equals(Buffer.from(wanted.pixels)), `orientation ${orientation}`);
    }
  });

  it("can be undone exactly by turning it back", () => {
    const original = samplePhotonImage({ width: 400, height: 300, seed: 9 });
    const master = original.get_bytes_webp();
    original.free();
    const turned = reorientPhoto(master, 6, "webp");
    const back = reorientPhoto(turned.master, 8, "webp");
    assert.ok(Buffer.from(pixelsOf(back.master).pixels).equals(Buffer.from(pixelsOf(master).pixels)));
  });

  it("refuses a master that is not a picture, or is over the size limits", () => {
    assert.throws(() => reorientPhoto(new TextEncoder().encode("nope"), 6, "jpeg"));
    const image = new PhotonImage(new Uint8Array(12_001 * 4 * 4).fill(255), 12_001, 4);
    const png = image.get_bytes();
    image.free();
    assert.throws(() => reorientPhoto(png, 6, "jpeg"), /dimensions are not allowed/);
  });
});
