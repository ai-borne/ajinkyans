import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { barAfter, barAt, type Bar } from "./bar-scroll.ts";

const HEIGHT = 73;
const ROOM = 5000;
const through = (tops: readonly number[], from: Bar = barAt(0)) => tops.reduce((bar, top) => barAfter(bar, { top, room: ROOM }, HEIGHT), from);

describe("the top bar while the page is scrolled", () => {
  it("goes away as the member scrolls down, and comes back as soon as they scroll up", () => {
    const down = through([60, 120, 200, 400]);
    assert.equal(down.away, true);
    assert.equal(through([390], down).away, false);
  });

  it("is always there at the top of the page, where its own room would be left empty", () => {
    assert.equal(through([20, 50, HEIGHT]).away, false);
    assert.equal(through([400, 800]).away, true);
    assert.equal(through([40], through([400, 800])).away, false);
  });

  it("does not move for a finger that only trembles, but does for a slow scroll", () => {
    const reading = barAt(500);
    assert.equal(through([503, 499, 502], reading).away, false);
    const away = through([700, 900]);
    assert.equal(through([897, 899, 896], away).away, true);
    assert.equal(through([897, 894, 891, 888], away).away, false);
  });

  it("is not fooled by the page springing back past either end", () => {
    const atTheEnd = through([4000, 5000]);
    assert.equal(through([5060, 5030, 5000], atTheEnd).away, true);
    assert.equal(through([-60, -20, 0]).away, false);
  });

  it("does not take the page getting shorter under the member for them scrolling up", () => {
    const atTheEnd = barAfter(barAt(0), { top: 700, room: 700 }, HEIGHT);
    const shorter = barAfter(atTheEnd, { top: 679, room: 679 }, HEIGHT);
    assert.equal(shorter.away, true);
    assert.equal(barAfter(shorter, { top: 660, room: 679 }, HEIGHT).away, false);
  });

  it("starts again from wherever the page has been put", () => {
    assert.deepEqual(barAt(900), { away: false, last: 900, turn: 900 });
    assert.equal(through([900], barAt(900)).away, false);
  });
});
