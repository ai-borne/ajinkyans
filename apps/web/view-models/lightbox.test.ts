import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lightboxAfterKey } from "./lightbox.ts";

describe("lightbox keys", () => {
  it("moves to the next and previous photograph and stops at the ends", () => {
    assert.equal(lightboxAfterKey("ArrowRight", 0, 3), 1);
    assert.equal(lightboxAfterKey("ArrowRight", 2, 3), 2);
    assert.equal(lightboxAfterKey("ArrowLeft", 2, 3), 1);
    assert.equal(lightboxAfterKey("ArrowLeft", 0, 3), 0);
  });

  it("closes on escape and ignores other keys", () => {
    assert.equal(lightboxAfterKey("Escape", 1, 3), null);
    assert.equal(lightboxAfterKey("Enter", 1, 3), 1);
  });
});
