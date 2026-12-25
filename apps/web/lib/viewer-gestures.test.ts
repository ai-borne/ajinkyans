import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DOUBLE_TAP_DISTANCE,
  DOUBLE_TAP_MS,
  MAX_SCALE,
  MIN_SCALE,
  SWIPE_MIN_DISTANCE,
  FULL_SIZE_PAST,
  NO_ZOOM,
  TAP_MAX_TRAVEL,
  clampPan,
  clampScale,
  drawnSize,
  isDoubleTap,
  pinchScale,
  pinched,
  pulled,
  settled,
  swipeDirection,
  swipeTarget,
  tapFrom,
  touchDistance,
  wheelScale,
  zoomAround,
  zoomStep,
  type Point,
  type Zoom,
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

describe("a quick flick", () => {
  it("moves on too, though it is shorter than a swipe, but not a slow drag of the same length", () => {
    assert.equal(swipeDirection({ dx: -40, dy: 0, ms: 80 }), 1);
    assert.equal(swipeDirection({ dx: 40, dy: 5, ms: 80 }), -1);
    assert.equal(swipeDirection({ dx: -40, dy: 0, ms: 600 }), 0);
  });

  it("is never a tap that wandered, a flick up or down, or a flick over a zoomed photograph", () => {
    assert.equal(swipeDirection({ dx: -TAP_MAX_TRAVEL, dy: 0, ms: 5 }), 0);
    assert.equal(swipeDirection({ dx: -40, dy: 60, ms: 80 }), 0);
    assert.equal(swipeDirection({ dx: -40, dy: 0, ms: 80 }, 2), 0);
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

  it("goes by the photograph's own edges, not the dark space round it", () => {
    // A wide photograph on an upright screen: 400 by 200 in the middle of 400 by 800.
    const drawn = drawnSize({ width: 400, height: 800 }, { width: 4000, height: 2000 });
    assert.deepEqual(drawn, { width: 400, height: 200 });
    const tall = { width: 400, height: 800 };
    assert.deepEqual(clampPan({ x: 1000, y: 1000 }, 2, tall, drawn), { x: 200, y: 0 });
    assert.deepEqual(clampPan({ x: 0, y: 1000 }, 4, tall, drawn), { x: 0, y: 0 });
    assert.deepEqual(drawnSize(tall, null), tall, "with no known size the whole space counts as the photograph");
    assert.deepEqual(drawnSize({ width: 800, height: 400 }, { width: 1000, height: 2000 }), { width: 200, height: 400 });
  });
});

describe("zooming around a point", () => {
  const room = { box: { width: 400, height: 400 }, photo: null };
  /** Where a spot of the photograph is on the screen, measured from the middle. */
  const onScreen = (spot: Point, { scale, offset }: Zoom) => ({ x: spot.x * scale + offset.x, y: spot.y * scale + offset.y });
  const spotUnder = (at: Point, { scale, offset }: Zoom) => ({ x: (at.x - offset.x) / scale, y: (at.y - offset.y) / scale });
  const near = (a: Point, b: Point) => assert.ok(touchDistance(a, b) < 0.001, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`);

  it("keeps whatever is under that point under it, in and out", () => {
    const at = { x: 120, y: -80 };
    const closer = zoomAround(NO_ZOOM, 2, at, room);
    assert.equal(closer.scale, 2);
    near(onScreen(at, closer), at);
    const spot = spotUnder(at, closer);
    const closest = zoomAround(closer, 4, at, room);
    near(onScreen(spot, closest), at);
    near(onScreen(spot, zoomAround(closest, 3, at, room)), at);
  });

  it("keeps the middle in the middle, and ends where it began", () => {
    assert.deepEqual(zoomAround(NO_ZOOM, 3, { x: 0, y: 0 }, room), { scale: 3, offset: { x: 0, y: 0 } });
    assert.deepEqual(zoomAround({ scale: 3, offset: { x: 90, y: -50 } }, 1, { x: 100, y: 100 }, room), NO_ZOOM);
  });

  it("never shows dark space past the photograph's edge, nor goes past the limits", () => {
    const corner = zoomAround(NO_ZOOM, 99, { x: 200, y: 200 }, room);
    assert.deepEqual(corner, { scale: MAX_SCALE, offset: { x: -600, y: -600 } });
    // Zoomed out about a corner, the photograph is brought back in from the edge.
    assert.deepEqual(zoomAround(corner, 2, { x: -200, y: -200 }, room).offset, { x: -200, y: -200 });
  });

  it("follows two fingers: the spot between them stays between them as they part, and moves as they move", () => {
    const start = { zoom: NO_ZOOM, fingers: [{ x: 50, y: 0 }, { x: 150, y: 0 }] as const };
    const parted = pinched(start, [{ x: 0, y: 0 }, { x: 200, y: 0 }], room);
    assert.equal(parted.scale, 2);
    near(onScreen({ x: 100, y: 0 }, parted), { x: 100, y: 0 });
    const moved = pinched(start, [{ x: -20, y: 30 }, { x: 180, y: 30 }], room);
    assert.equal(moved.scale, 2);
    near(onScreen({ x: 100, y: 0 }, moved), { x: 80, y: 30 });
  });
});

describe("letting go after a pinch", () => {
  it("counts a hair over 1x as 1x, so the next swipe moves on, and leaves a real zoom alone", () => {
    assert.deepEqual(settled({ scale: 1.04, offset: { x: 3, y: 0 } }), NO_ZOOM);
    const zoomed = { scale: 1.2, offset: { x: 30, y: 0 } };
    assert.equal(settled(zoomed), zoomed);
  });
});

describe("the + and − buttons and the mouse wheel", () => {
  it("go one whole step at a time, from 1x to 4x and back", () => {
    assert.deepEqual([1, 2, 3, 4].map((scale) => zoomStep(scale, 1)), [2, 3, 4, 4]);
    assert.deepEqual([4, 3, 2, 1].map((scale) => zoomStep(scale, -1)), [3, 2, 1, 1]);
    // From between two steps, as after a pinch, to the next one that way.
    assert.deepEqual([zoomStep(2.4, 1), zoomStep(2.4, -1)], [3, 2]);
  });

  it("zoom in as the wheel turns away and out as it turns back, by the same amount, whatever unit the browser counts in", () => {
    const notch = { deltaY: -100, deltaMode: 0, ctrlKey: false };
    const closer = wheelScale(2, notch);
    assert.ok(closer > 2.1 && closer < 3, `one notch goes from 2 to ${closer}`);
    assert.ok(Math.abs(wheelScale(closer, { ...notch, deltaY: 100 }) - 2) < 0.001);
    assert.ok(wheelScale(2, { ...notch, deltaY: -3, deltaMode: 1 }) > 2.05, "Firefox counts lines");
    assert.ok(wheelScale(2, { ...notch, deltaY: -5, ctrlKey: true }) > 2.05, "a touchpad's pinch comes in small steps");
    assert.equal(wheelScale(1, { ...notch, deltaY: 500 }), 1);
    assert.equal(wheelScale(4, { ...notch, deltaY: -500 }), 4);
  });

  it("ask for the full-size copy only past 2x", () => {
    assert.equal(FULL_SIZE_PAST, 2);
  });
});

describe("the photograph under a finger", () => {
  const between = { hasPrevious: true, hasNext: true };

  it("goes exactly as far as the finger, from where it began to be a swipe", () => {
    assert.equal(pulled({ dx: -100, dy: 0 }, between), -100 + TAP_MAX_TRAVEL);
    assert.equal(pulled({ dx: 100, dy: 20 }, between), 100 - TAP_MAX_TRAVEL);
  });

  it("stays put for a tap that wanders and for a finger going up or down", () => {
    assert.equal(pulled({ dx: TAP_MAX_TRAVEL, dy: 0 }, between), 0);
    assert.equal(pulled({ dx: 40, dy: -120 }, between), 0);
  });

  it("gives only a little where there is no photograph on that side", () => {
    const [first, last] = [{ hasPrevious: false, hasNext: true }, { hasPrevious: true, hasNext: false }];
    for (const [dx, place] of [[200, first], [-200, last]] as const) {
      const given = Math.abs(pulled({ dx, dy: 0 }, place));
      assert.ok(given > 0 && given < 80, `it gave ${given}`);
    }
    assert.equal(pulled({ dx: -200, dy: 0 }, first), -200 + TAP_MAX_TRAVEL);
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
