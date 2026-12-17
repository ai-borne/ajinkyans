import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ShrinkAttempt } from "../lib/shrink-plan.ts";
import { shrinkToLimit } from "./shrink-image.ts";

function blobOf(size: number) {
  return new Blob([new Uint8Array(size)], { type: "image/webp" });
}

describe("shrink to limit", () => {
  it("stops at the first attempt that fits and does not try the rest", async () => {
    const tried: ShrinkAttempt[] = [];
    const result = await shrinkToLimit({
      width: 6000,
      height: 4000,
      maxBytes: 100,
      encode: async (attempt) => {
        tried.push(attempt);
        return blobOf(tried.length < 3 ? 500 : 80);
      },
    });
    assert.equal(result?.size, 80);
    assert.equal(tried.length, 3);
  });

  it("returns a result that fits exactly at the limit", async () => {
    const result = await shrinkToLimit({
      width: 3000,
      height: 2000,
      maxBytes: 100,
      encode: async () => blobOf(100),
    });
    assert.equal(result?.size, 100);
  });

  it("gives up with nothing when no attempt fits", async () => {
    let calls = 0;
    const result = await shrinkToLimit({
      width: 6000,
      height: 4000,
      maxBytes: 100,
      encode: async () => {
        calls += 1;
        return blobOf(500);
      },
    });
    assert.equal(result, null);
    assert.ok(calls > 1);
  });

  it("skips an attempt that throws or returns an empty file and keeps going", async () => {
    let calls = 0;
    const result = await shrinkToLimit({
      width: 6000,
      height: 4000,
      maxBytes: 100,
      encode: async () => {
        calls += 1;
        if (calls === 1) throw new Error("canvas out of memory");
        if (calls === 2) return blobOf(0);
        if (calls === 3) return null;
        return blobOf(60);
      },
    });
    assert.equal(result?.size, 60);
    assert.equal(calls, 4);
  });

  it("tries one attempt at a time", async () => {
    let inFlight = 0;
    let most = 0;
    await shrinkToLimit({
      width: 6000,
      height: 4000,
      maxBytes: 100,
      encode: async () => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        await Promise.resolve();
        inFlight -= 1;
        return blobOf(500);
      },
    });
    assert.equal(most, 1);
  });

  it("gives up straight away for a photograph with no usable size", async () => {
    let calls = 0;
    const result = await shrinkToLimit({
      width: 0,
      height: 0,
      maxBytes: 100,
      encode: async () => {
        calls += 1;
        return blobOf(10);
      },
    });
    assert.equal(result, null);
    assert.equal(calls, 0);
  });
});
