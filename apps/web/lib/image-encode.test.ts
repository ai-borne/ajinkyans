import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PhotonImage, SamplingFilter, resize } from "@cf-wasm/photon/node";
import { sampleSpecs, samplePhotonImage, samplePng } from "./image-fixtures.ts";
import { encodePhoto, encodeThumbnail } from "./image-encode.ts";
import { outputSizes } from "./image-sizes.ts";

const THUMB_LIMIT = 60 * 1024;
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

describe("making the three copies of an uploaded photograph", () => {
  for (const spec of sampleSpecs) {
    describe(spec.name, () => {
      const encoded = encodePhoto(samplePng(spec));
      const expected = outputSizes(spec.width, spec.height);

      it("makes a thumbnail under 60 KB and a display file under 300 KB", () => {
        assert.ok(encoded.thumb.byteLength < THUMB_LIMIT, `thumb ${encoded.thumb.byteLength}`);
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

  it("keeps a small photograph at its own size and does not enlarge it", () => {
    const small = { width: 320, height: 240, seed: 2 };
    const encoded = encodePhoto(samplePng(small));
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
      assert.throws(() => encodePhoto(png), /dimensions are not allowed/);
    }
  });

  it("refuses bytes that are not a picture", () => {
    assert.throws(() => encodePhoto(new TextEncoder().encode("not a photograph")));
  });
});

describe("making a thumbnail from a stored master", () => {
  for (const spec of sampleSpecs) {
    it(`makes a JPEG thumbnail under 60 KB and reports the master's size, for the ${spec.name}`, () => {
      const { master, width, height } = encodePhoto(samplePng(spec));
      const made = encodeThumbnail(master);
      assert.ok(isJpeg(made.thumb));
      assert.ok(made.thumb.byteLength < THUMB_LIMIT, `thumb ${made.thumb.byteLength}`);
      assert.deepEqual(sizeOf(made.thumb), outputSizes(width, height).thumb);
      assert.deepEqual({ width: made.width, height: made.height }, { width, height });
    });
  }

  it("refuses a master that is not a picture", () => {
    assert.throws(() => encodeThumbnail(new TextEncoder().encode("nope")));
  });
});
