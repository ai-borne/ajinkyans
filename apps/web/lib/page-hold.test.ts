import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { pageHolder } from "./page-hold.ts";
import { appSourceFiles } from "./source-files.ts";

function page(overflow = "") {
  const style = { overflow };
  const { holdPage, ...asked } = pageHolder(() => style);
  return { style, hold: holdPage, ...asked };
}

describe("holding the page still", () => {
  it("stops it scrolling, and lets it scroll again after", () => {
    const { style, hold } = page();
    const letGo = hold();
    assert.equal(style.overflow, "hidden");
    letGo();
    assert.equal(style.overflow, "");
  });

  // A photograph's details over the viewer: leaving by a link takes both away at once, the viewer first.
  for (const [order, first, second] of [["the first to hold it", 0, 1], ["the last to hold it", 1, 0]] as const) {
    it(`lasts until everyone has let go, and no longer, when ${order} lets go first`, () => {
      const { style, hold } = page();
      const letGo = [hold(), hold()];
      letGo[first]!();
      assert.equal(style.overflow, "hidden");
      letGo[second]!();
      assert.equal(style.overflow, "");
    });
  }

  it("counts one holder letting go twice as once, so another's hold is not lost", () => {
    const { style, hold } = page();
    const letGo = hold();
    const other = hold();
    letGo();
    letGo();
    assert.equal(style.overflow, "hidden");
    other();
    assert.equal(style.overflow, "");
  });

  it("puts back what the page had before, each time", () => {
    const { style, hold } = page("clip");
    for (let time = 0; time < 2; time += 1) {
      hold()();
      assert.equal(style.overflow, "clip");
    }
  });
});

describe("what else is told of a held page", () => {
  it("is whether something is open over it, until the last one lets go", () => {
    const { hold, pageHeld } = page();
    assert.equal(pageHeld(), false);
    const letGo = [hold(), hold()];
    letGo[0]!();
    assert.equal(pageHeld(), true);
    letGo[1]!();
    assert.equal(pageHeld(), false);
  });

  it("is the moment something opens over a bare page, and not a second one over the first, for as long as anybody listens", () => {
    const { hold, whenHeld } = page();
    let times = 0;
    const stop = whenHeld(() => (times += 1));
    const letGo = [hold(), hold()];
    assert.equal(times, 1);
    for (const one of letGo) one();
    hold()();
    assert.equal(times, 2);
    stop();
    hold();
    assert.equal(times, 2);
  });
});

describe("what may hold the page still", () => {
  it("is this one count and nothing else, since two that each put back what they found can leave the page held for good", () => {
    const root = join(import.meta.dirname, "..");
    const holders = appSourceFiles(root)
      .filter((file) => /\.overflow[XY]?\b|["']overflow(?:-[xy])?["']/.test(readFileSync(file, "utf8")))
      .map((file) => relative(root, file));
    assert.deepEqual(holders, ["lib/page-hold.ts"]);
  });

  it("tells whoever waits for the page each time one has let go, and whether another still holds it, until they stop waiting", () => {
    const { hold, pageHeld, whenLetGo } = page();
    const heard: boolean[] = [];
    const stop = whenLetGo(() => heard.push(pageHeld()));
    const [viewer, sheet] = [hold(), hold()];
    sheet();
    sheet();
    assert.deepEqual(heard, [true]);
    viewer();
    assert.deepEqual(heard, [true, false]);
    stop();
    hold()();
    assert.deepEqual(heard, [true, false]);
  });
});
