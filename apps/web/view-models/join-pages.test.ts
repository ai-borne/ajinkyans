import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";
import { hasMorePages, joinPages } from "./join-pages.ts";

const shot = (id: string) => ({ id });

describe("joinPages", () => {
  it("adds a new page after the ones already shown, in order", () => {
    assert.deepEqual(joinPages([shot("a"), shot("b")], [shot("c"), shot("d")]), [shot("a"), shot("b"), shot("c"), shot("d")]);
  });

  it("never shows one photograph twice, keeping its first place", () => {
    assert.deepEqual(joinPages([shot("a"), shot("b")], [shot("b"), shot("c"), shot("c")]), [shot("a"), shot("b"), shot("c")]);
  });

  it("returns the first page unchanged when nothing came before", () => {
    const page = [shot("a")];
    assert.equal(joinPages([], page), page);
  });
});

describe("hasMorePages", () => {
  it("offers more only after a full page", () => {
    assert.equal(hasMorePages(PHOTO_PAGE_SIZE), true);
    assert.equal(hasMorePages(PHOTO_PAGE_SIZE - 1), false);
    assert.equal(hasMorePages(0), false);
  });
});
