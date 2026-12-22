import { describe, expect, it } from "vitest";
import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE, THUMB_MAX_EDGE } from "./constants";
import { dimensionsAllowed, fittedSize, outputSizes, variantSize } from "./image-sizes";

describe("fitting a picture inside a longest side", () => {
  it("shrinks the longest side to the limit and keeps the shape", () => {
    expect(fittedSize(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fittedSize(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("never enlarges a picture that is already small", () => {
    expect(fittedSize(300, 200, 1600)).toEqual({ width: 300, height: 200 });
    expect(fittedSize(1600, 1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it("never returns a side below one pixel", () => {
    expect(fittedSize(10_000, 1, 480)).toEqual({ width: 480, height: 1 });
  });
});

describe("the three sizes saved for each photograph", () => {
  it("fits master, display and thumbnail from the configured edges", () => {
    expect(outputSizes(8000, 6000)).toEqual({
      master: { width: MASTER_MAX_EDGE, height: 3072 },
      display: { width: DISPLAY_MAX_EDGE, height: 1200 },
      thumb: { width: THUMB_MAX_EDGE, height: 360 },
    });
  });

  it("keeps a small picture at its own size in all three", () => {
    const small = { width: 320, height: 240 };
    expect(outputSizes(320, 240)).toEqual({ master: small, display: small, thumb: small });
  });
});

describe("working out a copy's size from the saved master size", () => {
  it("gives the thumbnail, display and master sizes from one width and height", () => {
    expect(variantSize({ width: 4096, height: 3072 }, "thumb")).toEqual({ width: 480, height: 360 });
    expect(variantSize({ width: 4096, height: 3072 }, "display")).toEqual({ width: 1600, height: 1200 });
    expect(variantSize({ width: 4096, height: 3072 }, "master")).toEqual({ width: 4096, height: 3072 });
  });

  it("returns nothing for a photograph saved before sizes were kept", () => {
    expect(variantSize({ width: null, height: null }, "thumb")).toBe(null);
    expect(variantSize({ width: 4096, height: null }, "display")).toBe(null);
    expect(variantSize({ width: 0, height: 10 }, "display")).toBe(null);
  });
});

describe("refusing pictures that are too big to decode safely", () => {
  it("allows ordinary phone photographs", () => {
    expect(dimensionsAllowed(4032, 3024)).toBe(true);
    expect(dimensionsAllowed(12_000, 3000)).toBe(true);
  });

  it("refuses a side over 12000 pixels, or more than 40 million pixels, or an empty picture", () => {
    expect(dimensionsAllowed(12_001, 10)).toBe(false);
    expect(dimensionsAllowed(10, 12_001)).toBe(false);
    expect(dimensionsAllowed(8000, 5001)).toBe(false);
    expect(dimensionsAllowed(0, 100)).toBe(false);
    expect(dimensionsAllowed(100, 0)).toBe(false);
  });
});
