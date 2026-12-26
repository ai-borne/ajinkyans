// The maths behind the photo viewer's touch gestures. No browser here, so it is all testable.

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
// A swipe must travel at least this many pixels sideways, or it is a tap or a slip of the thumb.
export const SWIPE_MIN_DISTANCE = 60;
// A flick may be shorter, if it is at least this quick, in pixels a millisecond.
const FLICK_MIN_SPEED = 0.4;
// Past this zoom the display copy starts to look soft, so the full-size copy is asked for.
export const FULL_SIZE_PAST = 2;

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
// How far a photograph is zoomed, and how far its middle has moved from the middle of the screen.
export type Zoom = { scale: number; offset: Point };
// The space a photograph has, and the photograph as it is drawn in it at 1x. Null when its size is not known.
export type Room = { box: Size; photo: Size | null };

export const NO_ZOOM: Zoom = { scale: MIN_SCALE, offset: { x: 0, y: 0 } };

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
// A short swipe that was not a flick, a mostly vertical one, and any swipe while zoomed in (which pans instead) do nothing.
export function swipeDirection(delta: { dx: number; dy: number; ms?: number }, scale = MIN_SCALE): -1 | 0 | 1 {
  if (scale > MIN_SCALE) return 0;
  const across = Math.abs(delta.dx);
  if (across <= TAP_MAX_TRAVEL || Math.abs(delta.dy) > across) return 0;
  const flick = delta.ms !== undefined && across >= delta.ms * FLICK_MIN_SPEED;
  if (across < SWIPE_MIN_DISTANCE && !flick) return 0;
  return delta.dx < 0 ? 1 : -1;
}

// Where a swipe ends: one photograph along, or the same one. Never wraps, never skips.
export function swipeTarget(delta: { dx: number; dy: number }, index: number, count: number, scale = MIN_SCALE): number {
  if (count < 1) return index;
  return Math.min(count - 1, Math.max(0, index + swipeDirection(delta, scale)));
}

// How far the photograph has moved under a finger that has gone this far. It starts from where the finger stopped being a
// tap, so nothing jumps, and gives only a third of the way where there is no photograph on that side.
export function pulled(delta: { dx: number; dy: number }, sides: { hasPrevious: boolean; hasNext: boolean }): number {
  const { dx, dy } = delta;
  if (Math.abs(dx) <= TAP_MAX_TRAVEL || Math.abs(dy) > Math.abs(dx)) return 0;
  const moved = dx - Math.sign(dx) * TAP_MAX_TRAVEL;
  return (dx > 0 ? sides.hasPrevious : sides.hasNext) ? moved : moved / 3;
}

// The size a photograph is drawn at when all of it fits the space it has.
export function drawnSize(box: Size, photo: Size | null): Size {
  if (!photo || photo.width <= 0 || photo.height <= 0) return { width: box.width, height: box.height };
  const fit = Math.min(box.width / photo.width, box.height / photo.height);
  return { width: photo.width * fit, height: photo.height * fit };
}

// A zoomed photograph can be dragged only until its own edge meets the edge of the screen.
export function clampPan(offset: Point, scale: number, box: Size, drawn: Size = box): Point {
  const limit = (value: number, max: number) => (max <= 0 ? 0 : Math.min(max, Math.max(-max, value)));
  return {
    x: limit(offset.x, (drawn.width * scale - box.width) / 2),
    y: limit(offset.y, (drawn.height * scale - box.height) / 2),
  };
}

// Zooms to `scale` and carries the spot that was under `from` to `to`. Points are measured from the middle of the screen.
function zoomCarrying(zoom: Zoom, scale: number, from: Point, to: Point, { box, photo }: Room): Zoom {
  const next = clampScale(scale);
  const grown = next / zoom.scale;
  const offset = { x: to.x - (from.x - zoom.offset.x) * grown, y: to.y - (from.y - zoom.offset.y) * grown };
  return { scale: next, offset: clampPan(offset, next, box, drawnSize(box, photo)) };
}

// Zooms with whatever is under this point staying under it.
export const zoomAround = (zoom: Zoom, scale: number, at: Point, room: Room): Zoom => zoomCarrying(zoom, scale, at, at, room);

// How far one press of an arrow key goes: a quarter of the screen, so that nothing is passed by.
const KEY_STEP = 1 / 4;
const KEY_WAYS: Record<string, Point> = { ArrowRight: { x: -1, y: 0 }, ArrowLeft: { x: 1, y: 0 }, ArrowDown: { x: 0, y: -1 }, ArrowUp: { x: 0, y: 1 } };

/** A zoomed photograph moved by an arrow key, towards what lies that way. Null for any other key, or while it is not zoomed. */
export function movedByKey(zoom: Zoom, key: string, { box, photo }: Room): Zoom | null {
  const way = KEY_WAYS[key];
  if (!way || zoom.scale <= MIN_SCALE) return null;
  const offset = { x: zoom.offset.x + way.x * box.width * KEY_STEP, y: zoom.offset.y + way.y * box.height * KEY_STEP };
  return { scale: zoom.scale, offset: clampPan(offset, zoom.scale, box, drawnSize(box, photo)) };
}

export type TwoFingers = readonly [Point, Point];
const between = ([a, b]: TwoFingers): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// The zoom once two fingers have gone from where they began to where they are: the spot between them stays between them.
export function pinched(start: { zoom: Zoom; fingers: TwoFingers }, fingers: TwoFingers, room: Room): Zoom {
  const scale = pinchScale(start.zoom.scale, touchDistance(...start.fingers), touchDistance(...fingers));
  return zoomCarrying(start.zoom, scale, between(start.fingers), between(fingers), room);
}

// The + and − buttons go to the next whole zoom that way. A pinch can end a hair off a whole one, which counts as on it.
const HAIR = 0.01;
export function zoomStep(scale: number, way: 1 | -1): number {
  return clampScale(way === 1 ? Math.floor(scale + HAIR) + 1 : Math.ceil(scale - HAIR) - 1);
}

// Fingers rarely part company at exactly 1x. As good as 1x counts as 1x, or the next swipe would drag instead of moving on.
const NEARLY_UNZOOMED = 1.05;
export const settled = (zoom: Zoom): Zoom => (zoom.scale < NEARLY_UNZOOMED ? NO_ZOOM : zoom);

// Browsers count a wheel's turn in pixels, lines or pages, and send a touchpad's pinch as small turns with Ctrl held.
const WHEEL_UNIT_PX = [1, 33, 400];
const WHEEL_SPEED = 0.0018;
const TOUCHPAD_PINCH_SPEED = 0.01;

// The zoom after the wheel turns: closer as it turns away, further as it turns back.
export function wheelScale(scale: number, turn: { deltaY: number; deltaMode: number; ctrlKey: boolean }): number {
  const pixels = turn.deltaY * (WHEEL_UNIT_PX[turn.deltaMode] ?? 1);
  return clampScale(scale * Math.exp(-pixels * (turn.ctrlKey ? TOUCHPAD_PINCH_SPEED : WHEEL_SPEED)));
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
