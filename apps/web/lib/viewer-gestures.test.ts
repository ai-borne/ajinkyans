import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DOUBLE_TAP_DISTANCE,
  DOUBLE_TAP_MS,
  MAX_SCALE,
  MIN_SCALE,
  SWIPE_MIN_DISTANCE,
  TAP_MAX_TRAVEL,
  clampPan,
  clampScale,
  isDoubleTap,
  pinchScale,
  swipeDirection,
  swipeTarget,
  tapFrom,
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

describe("double tap", () => {
  const here = { x: 100, y: 200 };
  const tapAt = (at: number, x = here.x, y = here.y) => tapFrom({ x, y }, { x, y }, at, 1);

  it("keeps the limits small: a third of a second, and a fingertip's width apart", () => {
    assert.equal(DOUBLE_TAP_MS, 300);
    assert.equal(DOUBLE_TAP_DISTANCE, 40);
    assert.ok(TAP_MAX_TRAVEL < SWIPE_MIN_DISTANCE);
  });

  it("counts a one-finger touch that barely moved as a tap, where it ended and when", () => {
    assert.deepEqual(tapFrom(here, { x: here.x + TAP_MAX_TRAVEL, y: here.y }, 500, 1), { x: here.x + TAP_MAX_TRAVEL, y: here.y, at: 500 });
  });

  it("does not count a touch that travelled, or one that ever had two fingers (a pinch), as a tap", () => {
    assert.equal(tapFrom(here, { x: here.x + TAP_MAX_TRAVEL + 1, y: here.y }, 500, 1), null);
    assert.equal(tapFrom(here, here, 500, 2), null);
    assert.equal(tapFrom(here, here, 500, 0), null);
  });

  it("counts a second tap within the time and distance limits", () => {
    assert.equal(isDoubleTap(tapAt(1000), tapAt(1000 + DOUBLE_TAP_MS)!), true);
    assert.equal(isDoubleTap(tapAt(1000), tapAt(1100, here.x + 24, here.y + 32)!), true);
  });

  it("does not count two slow taps, or two taps far apart", () => {
    assert.equal(isDoubleTap(tapAt(1000), tapAt(1000 + DOUBLE_TAP_MS + 1)!), false);
    assert.equal(isDoubleTap(tapAt(1000), tapAt(1100, here.x + DOUBLE_TAP_DISTANCE + 1, here.y)!), false);
  });

  it("does not count a first tap alone, or taps whose times run backwards", () => {
    assert.equal(isDoubleTap(null, tapAt(1000)!), false);
    assert.equal(isDoubleTap(tapAt(1000), tapAt(900)!), false);
  });

  it("never counts a pinch, which gives no tap at all", () => {
    const pinch = tapFrom(here, here, 1100, 2);
    assert.equal(pinch, null);
    assert.equal(pinch == null ? false : isDoubleTap(tapAt(1000), pinch), false);
  });
});
