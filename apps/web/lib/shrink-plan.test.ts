import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DISPLAY_MAX_EDGE,
  MASTER_MAX_EDGE,
  MAX_SHRINK_SOURCE_BYTES,
  MAX_UPLOAD_BYTES,
  SHRINK_EDGES,
  SHRINK_QUALITIES,
} from "@ajinkyans/core";
import { isShrinkable, shrinkAttempts } from "./shrink-plan.ts";

function longest(attempt: { width: number; height: number }) {
  return Math.max(attempt.width, attempt.height);
}

describe("shrink settings", () => {
  it("keeps the ladders ordered from best to smallest and the source limit above the upload limit", () => {
    assert.equal(SHRINK_EDGES[0], MASTER_MAX_EDGE);
    assert.equal(SHRINK_EDGES[SHRINK_EDGES.length - 1], DISPLAY_MAX_EDGE);
    assert.deepEqual([...SHRINK_EDGES], [...SHRINK_EDGES].sort((a, b) => b - a));
    assert.deepEqual([...SHRINK_QUALITIES], [...SHRINK_QUALITIES].sort((a, b) => b - a));
    assert.ok(SHRINK_QUALITIES.every((quality) => quality > 0 && quality <= 1));
    assert.ok(MAX_SHRINK_SOURCE_BYTES > MAX_UPLOAD_BYTES);
  });
});

describe("shrink attempts", () => {
  it("starts at the archive master size and the best quality, then steps down", () => {
    const attempts = shrinkAttempts(6000, 4000);
    assert.equal(attempts.length, SHRINK_EDGES.length * SHRINK_QUALITIES.length);
    assert.equal(longest(attempts[0]), MASTER_MAX_EDGE);
    assert.equal(attempts[0].quality, SHRINK_QUALITIES[0]);
    assert.equal(longest(attempts[attempts.length - 1]), DISPLAY_MAX_EDGE);
    assert.equal(attempts[attempts.length - 1].quality, SHRINK_QUALITIES[SHRINK_QUALITIES.length - 1]);
    for (let index = 1; index < attempts.length; index += 1) {
      const before = attempts[index - 1];
      const after = attempts[index];
      assert.ok(longest(after) <= longest(before));
      if (longest(after) === longest(before)) assert.ok(after.quality < before.quality);
    }
  });

  it("keeps the shape of the photograph", () => {
    for (const attempt of shrinkAttempts(6000, 4000)) {
      assert.ok(Math.abs(attempt.width / attempt.height - 1.5) < 0.01);
    }
    for (const attempt of shrinkAttempts(3000, 9000)) {
      assert.ok(Math.abs(attempt.height / attempt.width - 3) < 0.01);
    }
  });

  it("never makes a photograph bigger than it already is", () => {
    const attempts = shrinkAttempts(3000, 2000);
    assert.equal(longest(attempts[0]), 3000);
    assert.ok(attempts.every((attempt) => attempt.width <= 3000 && attempt.height <= 2000));

    const small = shrinkAttempts(1000, 800);
    assert.deepEqual(
      small.map((attempt) => [attempt.width, attempt.height]),
      SHRINK_QUALITIES.map(() => [1000, 800]),
    );
  });

  it("gives nothing to try for a photograph with no usable size", () => {
    assert.deepEqual(shrinkAttempts(0, 100), []);
    assert.deepEqual(shrinkAttempts(100, -5), []);
    assert.deepEqual(shrinkAttempts(Number.NaN, 100), []);
    assert.deepEqual(shrinkAttempts(Number.POSITIVE_INFINITY, 100), []);
  });

  it("never rounds a very thin photograph down to zero", () => {
    for (const attempt of shrinkAttempts(20000, 1)) {
      assert.ok(attempt.width >= 1 && attempt.height >= 1);
    }
  });
});

describe("shrinkable files", () => {
  it("allows JPEG, PNG, WebP, and HEIC by type or by file name", () => {
    assert.equal(isShrinkable({ name: "a.jpg", type: "image/jpeg" }), true);
    assert.equal(isShrinkable({ name: "a.png", type: "image/png" }), true);
    assert.equal(isShrinkable({ name: "a.webp", type: "image/webp" }), true);
    assert.equal(isShrinkable({ name: "a.heic", type: "image/heic" }), true);
    assert.equal(isShrinkable({ name: "A.JPEG", type: "" }), true);
    assert.equal(isShrinkable({ name: "scan.heif", type: "" }), true);
  });

  it("leaves SVG and anything else alone", () => {
    assert.equal(isShrinkable({ name: "a.svg", type: "image/svg+xml" }), false);
    assert.equal(isShrinkable({ name: "a.jpg.svg", type: "" }), false);
    assert.equal(isShrinkable({ name: "a.gif", type: "image/gif" }), false);
    assert.equal(isShrinkable({ name: "notes.pdf", type: "application/pdf" }), false);
    assert.equal(isShrinkable({ name: "noext", type: "" }), false);
  });
});
