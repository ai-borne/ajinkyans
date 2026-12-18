import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { quarterFile, withExifOrientation } from "./image-fixtures.ts";
import { ORIENTATIONS, orientPixels, orientedSize, readOrientation, type Orientation } from "./image-orientation.ts";

// A picture 3 wide and 2 tall, one letter for each pixel:   a b c
//                                                            d e f
const LABELS = ["a", "b", "c", "d", "e", "f"];
function labelled(): Uint8Array {
  const pixels = new Uint8Array(LABELS.length * 4);
  LABELS.forEach((label, index) => pixels.set([label.charCodeAt(0), index, 7, 255], index * 4));
  return pixels;
}
function lettersOf(pixels: Uint8Array): string {
  return Array.from({ length: pixels.length / 4 }, (_, index) => String.fromCharCode(pixels[index * 4]!)).join("");
}

// What each EXIF orientation says the picture must be turned into, written out by hand from the EXIF standard.
// 1 as it is, 2 mirrored left to right, 3 turned half way, 4 mirrored top to bottom, 5 mirrored across the main
// diagonal, 6 turned a quarter clockwise, 7 mirrored across the other diagonal, 8 turned a quarter anticlockwise.
const expected: Record<Orientation, { letters: string; width: number; height: number }> = {
  1: { letters: "abcdef", width: 3, height: 2 },
  2: { letters: "cbafed", width: 3, height: 2 },
  3: { letters: "fedcba", width: 3, height: 2 },
  4: { letters: "defabc", width: 3, height: 2 },
  5: { letters: "adbecf", width: 2, height: 3 },
  6: { letters: "daebfc", width: 2, height: 3 },
  7: { letters: "fcebda", width: 2, height: 3 },
  8: { letters: "cfbead", width: 2, height: 3 },
};

describe("turning the pixels of a picture the way its EXIF orientation says", () => {
  for (const orientation of ORIENTATIONS) {
    it(`orientation ${orientation} gives the expected pixels and size`, () => {
      const turned = orientPixels(labelled(), 3, 2, orientation);
      assert.equal(lettersOf(turned.pixels), expected[orientation].letters);
      assert.deepEqual({ width: turned.width, height: turned.height }, { width: expected[orientation].width, height: expected[orientation].height });
      assert.deepEqual(orientedSize(3, 2, orientation), { width: expected[orientation].width, height: expected[orientation].height });
    });
  }

  it("keeps every colour channel of each pixel together", () => {
    const turned = orientPixels(labelled(), 3, 2, 6);
    const first = turned.pixels.subarray(0, 4);
    assert.deepEqual(Array.from(first), [..."d"].map((letter) => letter.charCodeAt(0)).concat([3, 7, 255]));
  });

  it("leaves the picture it was given untouched", () => {
    const original = labelled();
    const copy = original.slice();
    for (const orientation of ORIENTATIONS) orientPixels(original, 3, 2, orientation);
    assert.deepEqual(original, copy);
  });

  it("is undone by the opposite turn, so a wrong fix can be reversed exactly", () => {
    const undo: Record<Orientation, Orientation> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 8, 7: 7, 8: 6 };
    for (const orientation of ORIENTATIONS) {
      const there = orientPixels(labelled(), 3, 2, orientation);
      const back = orientPixels(there.pixels, there.width, there.height, undo[orientation]);
      assert.equal(lettersOf(back.pixels), "abcdef", `orientation ${orientation}`);
      assert.deepEqual({ width: back.width, height: back.height }, { width: 3, height: 2 });
    }
  });

  it("refuses pixels that do not match the stated size", () => {
    assert.throws(() => orientPixels(new Uint8Array(20), 3, 2, 6), /size/);
  });
});

describe("reading the EXIF orientation of an uploaded file", () => {
  const jpeg = quarterFile(64, 32, "jpeg");

  for (const orientation of ORIENTATIONS) {
    it(`reads orientation ${orientation}`, async () => {
      assert.equal(await readOrientation(withExifOrientation(jpeg, orientation)), orientation);
    });
  }

  it("takes a file with no EXIF block as upright", async () => {
    assert.equal(await readOrientation(jpeg), 1);
  });

  it("takes an orientation outside 1 to 8 as upright", async () => {
    for (const value of [0, 9, 200]) assert.equal(await readOrientation(withExifOrientation(jpeg, value)), 1, String(value));
  });

  it("takes bytes that are not a picture as upright, and never throws", async () => {
    assert.equal(await readOrientation(new TextEncoder().encode("not a photograph")), 1);
    assert.equal(await readOrientation(new Uint8Array(0)), 1);
  });

  it("takes a WebP, which the encoder writes without EXIF, as upright", async () => {
    assert.equal(await readOrientation(quarterFile(64, 32, "webp")), 1);
  });
});
