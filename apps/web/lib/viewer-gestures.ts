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
