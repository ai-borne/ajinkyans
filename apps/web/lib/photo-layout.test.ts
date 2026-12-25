import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isFirstInSight, PHOTO_LAYOUTS } from "./photo-layout.ts";

const marked = (layout: (typeof PHOTO_LAYOUTS)[number]) => Array.from({ length: 24 }, (_, place) => isFirstInSight(layout, place)).filter(Boolean).length;

describe("the photographs a page asks for first", () => {
  it("are the top two rows of a phone's grid, and only the first one shown whole, which is many times heavier", () => {
    assert.equal(marked("grid"), 6);
    assert.equal(marked("single"), 1);
  });

  it("start with the first photograph on the page, with none left out", () => {
    for (const layout of PHOTO_LAYOUTS) {
      const count = marked(layout);
      for (let place = 0; place < count; place += 1) assert.equal(isFirstInSight(layout, place), true);
    }
  });
});
