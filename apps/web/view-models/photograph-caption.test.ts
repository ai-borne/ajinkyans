import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { photoAlt } from "./photograph-caption.ts";

describe("a photograph's description for screen readers", () => {
  it("names it by the date in words, never the raw ISO date", () => {
    assert.equal(photoAlt({ capture_on: "1998-06-21", capture_year: 1998 }), copy.archive.alt("21 Jun 1998"));
    assert.doesNotMatch(photoAlt({ capture_on: "1998-06-21", capture_year: 1998 }), /\d{4}-\d{2}-\d{2}/);
  });

  it("names it by the year alone when only the year is known", () => {
    assert.equal(photoAlt({ capture_on: null, capture_year: 1975 }), copy.archive.alt("1975"));
  });

  it("says it is undated, in a sentence of its own, when nothing is known", () => {
    assert.equal(photoAlt({ capture_on: null, capture_year: null }), copy.archive.altUndated);
    assert.equal(photoAlt({ capture_on: "garbage", capture_year: null }), copy.archive.altUndated);
  });
});
