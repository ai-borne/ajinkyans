import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE, THUMB_MAX_EDGE } from "@ajinkyans/core";
import { dimensionsAllowed, fittedSize, outputSizes, variantSize } from "./image-sizes.ts";

describe("fitting a picture inside a longest side", () => {
  it("shrinks the longest side to the limit and keeps the shape", () => {
    assert.deepEqual(fittedSize(4000, 3000, 1600), { width: 1600, height: 1200 });
    assert.deepEqual(fittedSize(3000, 4000, 1600), { width: 1200, height: 1600 });
  });

  it("never enlarges a picture that is already small", () => {
    assert.deepEqual(fittedSize(300, 200, 1600), { width: 300, height: 200 });
    assert.deepEqual(fittedSize(1600, 1600, 1600), { width: 1600, height: 1600 });
  });

  it("never returns a side below one pixel", () => {
    assert.deepEqual(fittedSize(10_000, 1, 480), { width: 480, height: 1 });
  });
});

describe("the three sizes saved for each photograph", () => {
  it("fits master, display and thumbnail from the configured edges", () => {
    assert.deepEqual(outputSizes(8000, 6000), {
      master: { width: MASTER_MAX_EDGE, height: 3072 },
      display: { width: DISPLAY_MAX_EDGE, height: 1200 },
      thumb: { width: THUMB_MAX_EDGE, height: 360 },
    });
  });

  it("keeps a small picture at its own size in all three", () => {
    const small = { width: 320, height: 240 };
    assert.deepEqual(outputSizes(320, 240), { master: small, display: small, thumb: small });
  });
});

describe("working out a copy's size from the saved master size", () => {
  it("gives the thumbnail, display and master sizes from one width and height", () => {
    assert.deepEqual(variantSize({ width: 4096, height: 3072 }, "thumb"), { width: 480, height: 360 });
    assert.deepEqual(variantSize({ width: 4096, height: 3072 }, "display"), { width: 1600, height: 1200 });
    assert.deepEqual(variantSize({ width: 4096, height: 3072 }, "master"), { width: 4096, height: 3072 });
  });

  it("returns nothing for a photograph saved before sizes were kept", () => {
    assert.equal(variantSize({ width: null, height: null }, "thumb"), null);
    assert.equal(variantSize({ width: 4096, height: null }, "display"), null);
    assert.equal(variantSize({ width: 0, height: 10 }, "display"), null);
  });
});

describe("refusing pictures that are too big to decode safely", () => {
  it("allows ordinary phone photographs", () => {
    assert.equal(dimensionsAllowed(4032, 3024), true);
    assert.equal(dimensionsAllowed(12_000, 3000), true);
  });

  it("refuses a side over 12000 pixels, or more than 40 million pixels, or an empty picture", () => {
    assert.equal(dimensionsAllowed(12_001, 10), false);
    assert.equal(dimensionsAllowed(10, 12_001), false);
    assert.equal(dimensionsAllowed(8000, 5001), false);
    assert.equal(dimensionsAllowed(0, 100), false);
    assert.equal(dimensionsAllowed(100, 0), false);
  });
});
