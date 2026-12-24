import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PhotonImage, SamplingFilter, resize } from "@cf-wasm/photon/node";
import { DERIVED_JPEG_QUALITY, MASTER_JPEG_QUALITY, THUMB_TARGET_BYTES, outputSizes } from "@ajinkyans/core";
import { sampleSpecs, samplePhotonImage, samplePng } from "./image-fixtures.ts";
import { encodeDerivedCopies, reorientPhoto } from "./image-encode.ts";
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

// The average distance, in levels of 255, between the same pixel of two pictures of the same size.
function meanError(a: Uint8Array, b: Uint8Array) {
  const first = PhotonImage.new_from_byteslice(a);
  const second = PhotonImage.new_from_byteslice(b);
  try {
    const left = first.get_raw_pixels();
    const right = second.get_raw_pixels();
    let total = 0;
    let count = 0;
    for (let at = 0; at < left.length; at += 4) {
      for (let channel = 0; channel < 3; channel += 1) {
        total += Math.abs(left[at + channel]! - right[at + channel]!);
        count += 1;
      }
    }
    return total / count;
  } finally {
    first.free();
    second.free();
  }
}

// An upright photograph remade as all three copies, with a JPEG master.
const encode = (file: Uint8Array) => reorientPhoto(file, 1, "jpeg");

// Every sample is encoded once, up front, so the suites below can stay plain.
const encodedSamples = new Map(sampleSpecs.map((spec) => [spec.name, encode(samplePng(spec))] as const));

describe("remaking the three copies of a photograph", () => {
  for (const spec of sampleSpecs) {
    describe(spec.name, () => {
      const encoded = encodedSamples.get(spec.name)!;
      const expected = outputSizes(spec.width, spec.height);

      it("makes a thumbnail within the tile image budget and a display file under 300 KB", () => {
        assert.ok(encoded.thumb.byteLength < THUMB_LIMIT, `thumb ${encoded.thumb.byteLength}, the budget is ${THUMB_LIMIT}`);
        assert.ok(encoded.display.byteLength < DISPLAY_LIMIT, `display ${encoded.display.byteLength}`);
      });

      it("makes all three copies as JPEG, the master at a higher quality than the two small copies", () => {
        assert.ok(isJpeg(encoded.thumb));
        assert.ok(isJpeg(encoded.display));
        assert.ok(isJpeg(encoded.master));
        assert.ok(MASTER_JPEG_QUALITY > DERIVED_JPEG_QUALITY);
        assert.ok(MASTER_JPEG_QUALITY >= 90, "a master is kept at high quality");
      });

      it("fits each copy inside its longest side and reports the master's size", () => {
        assert.deepEqual(sizeOf(encoded.thumb), expected.thumb);
        assert.deepEqual(sizeOf(encoded.display), expected.display);
        assert.deepEqual(sizeOf(encoded.master), expected.master);
        assert.deepEqual({ width: encoded.width, height: encoded.height }, expected.master);
      });

      it("makes the master from the resized picture at the master quality, in one lossy step", () => {
        const source = samplePhotonImage(spec);
        const sized = resize(source, expected.master.width, expected.master.height, SamplingFilter.Lanczos3);
        try {
          assert.deepEqual(encoded.master, sized.get_bytes_jpeg(MASTER_JPEG_QUALITY));
        } finally {
          sized.free();
          source.free();
        }
      });

      it("keeps the master close to the picture it was made from, and well under the lossless copy it replaces", () => {
        const source = samplePhotonImage(spec);
        const sized = resize(source, expected.master.width, expected.master.height, SamplingFilter.Lanczos3);
        try {
          const lossless = sized.get_bytes_webp();
          // Grain is the hardest thing for a JPEG to keep, and these pictures are grainy on purpose.
          assert.ok(meanError(encoded.master, lossless) < 4, `mean error ${meanError(encoded.master, lossless)} levels of 255`);
          assert.ok(encoded.master.byteLength < lossless.byteLength, `master ${encoded.master.byteLength} against lossless ${lossless.byteLength}`);
        } finally {
          sized.free();
          source.free();
        }
      });
    });
  }

  it("keeps a small photograph at its own size and does not enlarge it", () => {
    const small = { width: 320, height: 240, seed: 2 };
    const encoded = encode(samplePng(small));
    for (const copy of [encoded.thumb, encoded.display, encoded.master]) {
      assert.deepEqual(sizeOf(copy), { width: 320, height: 240 });
    }
    assert.deepEqual({ width: encoded.width, height: encoded.height }, { width: 320, height: 240 });
  });

  it("refuses a picture whose sides or pixel count are over the limits, before making any copy", () => {
    for (const [width, height] of [
      [12_001, 4],
      [4, 12_001],
      [7000, 6000],
    ] as const) {
      const image = new PhotonImage(new Uint8Array(width * height * 4).fill(255), width, height);
      const png = image.get_bytes();
      image.free();
      assert.throws(() => encode(png), /dimensions are not allowed/);
    }
  });

  it("refuses bytes that are not a picture", () => {
    assert.throws(() => encode(new TextEncoder().encode("not a photograph")));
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

  it("lowers the quality of a thumbnail that is too heavy, as the phone does, and keeps its size and type", () => {
    // Nothing but noise, the heaviest picture there is of its size.
    const noise = new Uint8Array(480 * 360 * 4).map((_, at) => (at % 4 === 3 ? 255 : (at * 7919 + ((at * at) % 104729)) % 256));
    const image = new PhotonImage(noise, 480, 360);
    const [master, atFullQuality] = [image.get_bytes(), image.get_bytes_jpeg(DERIVED_JPEG_QUALITY).byteLength];
    image.free();
    const { thumb } = encodeDerivedCopies(master);
    assert.ok(atFullQuality > THUMB_TARGET_BYTES, "the picture is not heavy enough to prove anything");
    assert.ok(thumb.byteLength < atFullQuality);
    assert.ok(isJpeg(thumb));
    assert.deepEqual(sizeOf(thumb), { width: 480, height: 360 });
  });

  it("holds a tile picture to the one size the phone aims for", () => {
    assert.equal(THUMB_LIMIT, THUMB_TARGET_BYTES);
  });

  it("does not enlarge a small master", () => {
    const { master } = encode(samplePng({ width: 320, height: 240, seed: 2 }));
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
