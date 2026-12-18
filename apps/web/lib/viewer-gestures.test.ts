import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_SCALE,
  MIN_SCALE,
  SWIPE_MIN_DISTANCE,
  clampPan,
  clampScale,
  pinchScale,
  swipeDirection,
  swipeTarget,
  touchDistance,
} from "./viewer-gestures.ts";

describe("swipe", () => {
  const long = SWIPE_MIN_DISTANCE + 20;
  const short = SWIPE_MIN_DISTANCE - 10;

  it("does nothing for a short swipe, in either direction", () => {
    assert.equal(swipeTarget({ dx: -short, dy: 0 }, 2, 5), 2);
    assert.equal(swipeTarget({ dx: short, dy: 0 }, 2, 5), 2);
    assert.equal(swipeTarget({ dx: 0, dy: 0 }, 2, 5), 2);
  });

  it("moves one photograph for a long swipe: left goes forward, right goes back", () => {
    assert.equal(swipeTarget({ dx: -long, dy: 0 }, 2, 5), 3);
    assert.equal(swipeTarget({ dx: long, dy: 0 }, 2, 5), 1);
  });

  it("moves only one photograph however long the swipe is", () => {
    assert.equal(swipeTarget({ dx: -long * 10, dy: 0 }, 2, 5), 3);
    assert.equal(swipeTarget({ dx: long * 10, dy: 0 }, 2, 5), 1);
  });

  it("does not wrap past the first or the last photograph", () => {
    assert.equal(swipeTarget({ dx: long, dy: 0 }, 0, 5), 0);
    assert.equal(swipeTarget({ dx: -long, dy: 0 }, 4, 5), 4);
    assert.equal(swipeTarget({ dx: -long, dy: 0 }, 0, 1), 0);
  });

  it("ignores a mostly vertical swipe, so scrolling the caption never changes the photograph", () => {
    assert.equal(swipeTarget({ dx: -long, dy: long * 2 }, 2, 5), 2);
    assert.equal(swipeTarget({ dx: long, dy: -long * 2 }, 2, 5), 2);
  });

  it("does not move while the photograph is zoomed in, where a drag pans instead", () => {
    assert.equal(swipeTarget({ dx: -long, dy: 0 }, 2, 5, 2), 2);
    assert.equal(swipeTarget({ dx: -long, dy: 0 }, 2, 5, MIN_SCALE), 3);
  });

  it("stays on a photograph that is not in the list", () => {
    assert.equal(swipeTarget({ dx: -long, dy: 0 }, 0, 0), 0);
  });
});

describe("swipe direction", () => {
  it("says forward for a long swipe left, back for a long swipe right, and none otherwise", () => {
    assert.equal(swipeDirection({ dx: -SWIPE_MIN_DISTANCE, dy: 0 }), 1);
    assert.equal(swipeDirection({ dx: SWIPE_MIN_DISTANCE, dy: 0 }), -1);
    assert.equal(swipeDirection({ dx: SWIPE_MIN_DISTANCE - 1, dy: 0 }), 0);
    assert.equal(swipeDirection({ dx: -SWIPE_MIN_DISTANCE, dy: SWIPE_MIN_DISTANCE + 1 }), 0);
    assert.equal(swipeDirection({ dx: -SWIPE_MIN_DISTANCE * 3, dy: 0 }, 1.5), 0);
  });
});

describe("pinch", () => {
  it("keeps the zoom between 1x and 4x", () => {
    assert.equal(MIN_SCALE, 1);
    assert.equal(MAX_SCALE, 4);
    assert.equal(clampScale(0.2), 1);
    assert.equal(clampScale(1), 1);
    assert.equal(clampScale(2.5), 2.5);
    assert.equal(clampScale(4), 4);
    assert.equal(clampScale(9), 4);
  });

  it("scales by how much the fingers moved apart or together", () => {
    assert.equal(pinchScale(1, 100, 200), 2);
    assert.equal(pinchScale(2, 100, 150), 3);
    assert.equal(pinchScale(2, 100, 50), 1);
  });

  it("never goes past the limits however far the fingers move", () => {
    assert.equal(pinchScale(1, 100, 10_000), MAX_SCALE);
    assert.equal(pinchScale(3, 100, 1), MIN_SCALE);
  });

  it("stays put when the starting distance is zero or a number is not finite", () => {
    assert.equal(pinchScale(2, 0, 100), 2);
    assert.equal(pinchScale(2, Number.NaN, 100), 2);
    assert.equal(pinchScale(2, 100, Number.POSITIVE_INFINITY), 2);
    assert.equal(clampScale(Number.NaN), MIN_SCALE);
  });

  it("measures the distance between two touches", () => {
    assert.equal(touchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
    assert.equal(touchDistance({ x: 10, y: 10 }, { x: 10, y: 10 }), 0);
  });
});

describe("pan", () => {
  const box = { width: 400, height: 300 };

  it("does not move a photograph that is not zoomed", () => {
    assert.deepEqual(clampPan({ x: 50, y: -50 }, 1, box), { x: 0, y: 0 });
  });

  it("lets a zoomed photograph move only as far as its own edges", () => {
    assert.deepEqual(clampPan({ x: 1000, y: -1000 }, 2, box), { x: 200, y: -150 });
    assert.deepEqual(clampPan({ x: 40, y: -20 }, 2, box), { x: 40, y: -20 });
    assert.deepEqual(clampPan({ x: -1000, y: 1000 }, 4, box), { x: -600, y: 450 });
  });
});
