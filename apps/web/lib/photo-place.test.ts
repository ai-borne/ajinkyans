import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { placeKeeper, type PhotoOnPage } from "./photo-place.ts";

// A made-up page: photographs with a top and a height, measured from the top of the page, and how far it is scrolled.
function pageOf(photos: { id: string; top: number; height: number }[], scrolled = 0, line = 100) {
  const page = {
    scrolled,
    photos,
    seen: (): PhotoOnPage[] => page.photos.map(({ id, top, height }) => ({ id, top: top - page.scrolled, bottom: top + height - page.scrolled })),
    line: () => line,
    scrollTop: () => page.scrolled,
    scrollBy: (distance: number) => void (page.scrolled += distance),
    topOf: (id: string) => page.photos.find((photo) => photo.id === id)!.top - page.scrolled,
  };
  return page;
}
const NAMES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];
const grid = NAMES.map((id, index) => ({ id, top: 200 + Math.floor(index / 3) * 120, height: 118 }));
const single = NAMES.map((id, index) => ({ id, top: 200 + index * 500, height: 300 }));

describe("keeping the place when the photographs are laid out another way", () => {
  it("puts the photograph the member was looking at just under the buttons that stay on the screen", () => {
    // The third row, g to i, is the first one at least half in sight.
    const page = pageOf(grid, 360);
    const keeper = placeKeeper(page);
    keeper.note();
    page.photos = single;
    keeper.restore();
    assert.equal(page.topOf("g"), 100);
  });

  it("does not move at all at the top of the page, where the first photograph stays where it is", () => {
    const page = pageOf(grid, 0);
    const keeper = placeKeeper(page);
    keeper.note();
    page.photos = single;
    keeper.restore();
    assert.equal(page.scrolled, 0);
  });

  it("comes back to the very photograph it left, though the first in its row is another one", () => {
    const page = pageOf(single, 200 + 7 * 500 - 100);
    const keeper = placeKeeper(page);
    keeper.note();
    page.photos = grid;
    keeper.restore();
    keeper.note();
    page.photos = single;
    keeper.restore();
    assert.equal(page.topOf("h"), 100);
  });

  it("goes by what is on the screen now once the member has scrolled on", () => {
    const page = pageOf(single, 200 + 7 * 500 - 100);
    const keeper = placeKeeper(page);
    keeper.note();
    page.photos = grid;
    keeper.restore();
    page.scrolled = 0;
    keeper.note();
    page.photos = single;
    keeper.restore();
    assert.equal(page.topOf("a"), 200);
  });

  it("takes the last photograph when none is half in sight, as at the very end of a list", () => {
    const page = pageOf(single, 200 + 11 * 500 + 100);
    const keeper = placeKeeper(page);
    keeper.note();
    page.photos = grid;
    keeper.restore();
    assert.equal(page.topOf("l"), 100);
  });

  it("does nothing with no photographs, or when the one it noted has gone, or when nothing was noted", () => {
    for (const [before, after] of [[[], grid], [grid, []]] as const) {
      const page = pageOf([...before], 50);
      const keeper = placeKeeper(page);
      keeper.restore();
      keeper.note();
      page.photos = [...after];
      keeper.restore();
      assert.equal(page.scrolled, 50);
    }
  });
});
