// The maths behind the photo viewer's touch gestures. No browser here, so it is all testable.

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
// A swipe must travel at least this many pixels sideways, or it is a tap or a slip of the thumb.
export const SWIPE_MIN_DISTANCE = 60;

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function touchDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// The zoom after two fingers move from `startDistance` apart to `distance` apart, starting from `startScale`.
export function pinchScale(startScale: number, startDistance: number, distance: number): number {
  if (!Number.isFinite(startDistance) || !Number.isFinite(distance) || startDistance <= 0) return clampScale(startScale);
  return clampScale(startScale * (distance / startDistance));
}

// Which way a one-finger swipe goes: 1 for forward (a swipe left), -1 for back (a swipe right), 0 for none.
// A short swipe, a mostly vertical one, and any swipe while zoomed in (which pans instead) do nothing.
export function swipeDirection(delta: { dx: number; dy: number }, scale = MIN_SCALE): -1 | 0 | 1 {
  if (scale > MIN_SCALE) return 0;
  if (Math.abs(delta.dx) < SWIPE_MIN_DISTANCE || Math.abs(delta.dy) > Math.abs(delta.dx)) return 0;
  return delta.dx < 0 ? 1 : -1;
}

// Where a swipe ends: one photograph along, or the same one. Never wraps, never skips.
export function swipeTarget(delta: { dx: number; dy: number }, index: number, count: number, scale = MIN_SCALE): number {
  if (count < 1) return index;
  return Math.min(count - 1, Math.max(0, index + swipeDirection(delta, scale)));
}

// A zoomed photograph can be dragged only until its own edge meets the edge of the screen.
export function clampPan(offset: Point, scale: number, box: Size): Point {
  const limitX = (box.width * (scale - MIN_SCALE)) / 2;
  const limitY = (box.height * (scale - MIN_SCALE)) / 2;
  const limit = (value: number, max: number) => (max <= 0 ? 0 : Math.min(max, Math.max(-max, value)));
  return { x: limit(offset.x, limitX), y: limit(offset.y, limitY) };
}

// A double tap likes the photograph. Two quick taps close together count; a slow pair, a pair far apart, a touch that
// travelled (a swipe or a drag) and anything that had two fingers down (a pinch) do not.
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_DISTANCE = 40;
// A finger may wander this far and still be tapping. Well under a swipe, so the two never overlap.
export const TAP_MAX_TRAVEL = 10;

export type Tap = Point & { at: number };

// The tap a finished touch makes, or null when it was not a tap. `fingers` is the most that were down during it.
export function tapFrom(start: Point, end: Point, at: number, fingers: number): Tap | null {
  if (fingers !== 1 || touchDistance(start, end) > TAP_MAX_TRAVEL) return null;
  return { x: end.x, y: end.y, at };
}

export function isDoubleTap(previous: Tap | null, current: Tap): boolean {
  if (!previous) return false;
  const gap = current.at - previous.at;
  return gap >= 0 && gap <= DOUBLE_TAP_MS && touchDistance(previous, current) <= DOUBLE_TAP_DISTANCE;
}
