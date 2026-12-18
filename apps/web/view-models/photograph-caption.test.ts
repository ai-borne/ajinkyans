import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { photoCaption, photoCaptionLines } from "./photograph-caption.ts";

function card(over: Partial<PhotoCard> = {}): PhotoCard {
  return {
    id: "7d3f5a52-0c2e-4f6e-9a55-000000000001",
    uploader_id: "u1",
    uploader_username: "Asha",
    uploader_school_number: "1001",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: [],
    ...over,
  };
}

describe("a photograph's caption lines", () => {
  it("lead with 'Waiting for review' while the photograph is held, so the viewer says it too", () => {
    const lines = photoCaptionLines(card({ held: true }));
    assert.equal(lines[0], copy.archive.waitingForReview);
    assert.deepEqual(lines.slice(1), photoCaptionLines(card()));
  });

  it("do not mention review for a clear photograph, or when the status is not known", () => {
    for (const held of [false, null, undefined]) {
      assert.equal(photoCaptionLines(card({ held })).includes(copy.archive.waitingForReview), false, String(held));
    }
  });

  it("carry the label into the one-line caption too", () => {
    assert.ok(photoCaption(card({ held: true })).startsWith(copy.archive.waitingForReview));
  });
});
