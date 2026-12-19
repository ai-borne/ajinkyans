import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PhotonImage, SamplingFilter, resize } from "@cf-wasm/photon/node";
import { sampleSpecs, samplePhotonImage, samplePng } from "./image-fixtures.ts";
import { encodeDerivedCopies, encodePhoto } from "./image-encode.ts";
import { outputSizes } from "./image-sizes.ts";
import { loadBudget } from "./performance-budget.ts";

const THUMB_LIMIT = loadBudget().tileImageBytes;
const DISPLAY_LIMIT = 300 * 1024;

function sizeOf(bytes: Uint8Array) {
  const image = PhotonImage.new_from_byteslice(bytes);
  try {
    return { width: image.get_width(), height: image.get_height() };
  } finally {
    image.free();
  }
}

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isWebp = (bytes: Uint8Array) =>
  new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP";

// Every sample is encoded once, up front, so the suites below can stay plain.
const encodedSamples = new Map(
  await Promise.all(sampleSpecs.map(async (spec) => [spec.name, await encodePhoto(samplePng(spec))] as const)),
);

describe("making the three copies of an uploaded photograph", () => {
  for (const spec of sampleSpecs) {
    describe(spec.name, () => {
      const encoded = encodedSamples.get(spec.name)!;
      const expected = outputSizes(spec.width, spec.height);

      it("makes a thumbnail within the tile image budget and a display file under 300 KB", () => {
        assert.ok(encoded.thumb.byteLength < THUMB_LIMIT, `thumb ${encoded.thumb.byteLength}, the budget is ${THUMB_LIMIT}`);
        assert.ok(encoded.display.byteLength < DISPLAY_LIMIT, `display ${encoded.display.byteLength}`);
      });

      it("makes the thumbnail and display as JPEG and the master as WebP", () => {
        assert.ok(isJpeg(encoded.thumb));
        assert.ok(isJpeg(encoded.display));
        assert.ok(isWebp(encoded.master));
      });

      it("fits each copy inside its longest side and reports the master's size", () => {
        assert.deepEqual(sizeOf(encoded.thumb), expected.thumb);
        assert.deepEqual(sizeOf(encoded.display), expected.display);
        assert.deepEqual(sizeOf(encoded.master), expected.master);
        assert.deepEqual({ width: encoded.width, height: encoded.height }, expected.master);
      });

      it("leaves the master exactly as the old single-WebP path made it", () => {
        const source = samplePhotonImage(spec);
        const sized = resize(source, expected.master.width, expected.master.height, SamplingFilter.Lanczos3);
        try {
          assert.deepEqual(encoded.master, sized.get_bytes_webp());
        } finally {
          sized.free();
          source.free();
        }
      });
    });
  }

  it("keeps a small photograph at its own size and does not enlarge it", async () => {
    const small = { width: 320, height: 240, seed: 2 };
    const encoded = await encodePhoto(samplePng(small));
    for (const copy of [encoded.thumb, encoded.display, encoded.master]) {
      assert.deepEqual(sizeOf(copy), { width: 320, height: 240 });
    }
    assert.deepEqual({ width: encoded.width, height: encoded.height }, { width: 320, height: 240 });
  });

  it("refuses a picture whose sides or pixel count are over the limits, before making any copy", async () => {
    for (const [width, height] of [
      [12_001, 4],
      [4, 12_001],
      [7000, 6000],
    ] as const) {
      const image = new PhotonImage(new Uint8Array(width * height * 4).fill(255), width, height);
      const png = image.get_bytes();
      image.free();
      await assert.rejects(() => encodePhoto(png), /dimensions are not allowed/);
    }
  });

  it("refuses bytes that are not a picture", async () => {
    await assert.rejects(() => encodePhoto(new TextEncoder().encode("not a photograph")));
  });
});

describe("making the display and thumbnail copies again from a stored master", () => {
  for (const spec of sampleSpecs) {
    describe(spec.name, () => {
      const { master, width, height, display: uploaded } = encodedSamples.get(spec.name)!;
      const made = encodeDerivedCopies(master);

      it("makes a JPEG display file under 300 KB and a JPEG thumbnail within the tile image budget", () => {
        assert.ok(isJpeg(made.display));
        assert.ok(isJpeg(made.thumb));
        assert.ok(made.display.byteLength < DISPLAY_LIMIT, `display ${made.display.byteLength}`);
        assert.ok(made.thumb.byteLength < THUMB_LIMIT, `thumb ${made.thumb.byteLength}, the budget is ${THUMB_LIMIT}`);
      });

      it("fits each copy to the same longest sides an upload uses, and reports the master's size", () => {
        assert.deepEqual(sizeOf(made.display), outputSizes(width, height).display);
        assert.deepEqual(sizeOf(made.thumb), outputSizes(width, height).thumb);
        assert.deepEqual(sizeOf(made.display), sizeOf(uploaded));
        assert.deepEqual({ width: made.width, height: made.height }, { width, height });
      });
    });
  }

  it("does not enlarge a small master", async () => {
    const { master } = await encodePhoto(samplePng({ width: 320, height: 240, seed: 2 }));
    const made = encodeDerivedCopies(master);
    assert.deepEqual(sizeOf(made.display), { width: 320, height: 240 });
    assert.deepEqual(sizeOf(made.thumb), { width: 320, height: 240 });
  });

  it("refuses a master that is not a picture", () => {
    assert.throws(() => encodeDerivedCopies(new TextEncoder().encode("nope")));
  });

  it("refuses a master over the size limits an upload has, before making any copy", () => {
    const image = new PhotonImage(new Uint8Array(12_001 * 4 * 4).fill(255), 12_001, 4);
    const png = image.get_bytes();
    image.free();
    assert.throws(() => encodeDerivedCopies(png), /dimensions are not allowed/);
  });
});
