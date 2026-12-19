"use client";

import { useRef, useState, type TouchEvent } from "react";
import {
  MIN_SCALE,
  clampPan,
  isDoubleTap,
  pinchScale,
  swipeDirection,
  tapFrom,
  touchDistance,
  type Point,
  type Tap,
} from "@/lib/viewer-gestures";

type Fingers = TouchEvent<HTMLElement>["touches"];

const point = (touch: { clientX: number; clientY: number }): Point => ({ x: touch.clientX, y: touch.clientY });

// Touch on the photograph: a long swipe moves one photograph, two fingers zoom between 1x and 4x, one finger drags a
// zoomed photograph, and a double tap calls onDoubleTap (a like, where the screen gives one). The maths is in
// lib/viewer-gestures.ts; this only reads the touches and keeps the result.
export function useViewerGestures(options: {
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onDoubleTap?: () => void;
}) {
  const [scale, setScale] = useState(MIN_SCALE);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [touching, setTouching] = useState(false);
  // Where a one-finger touch began, and where it was last seen (for dragging).
  const origin = useRef<Point | null>(null);
  const last = useRef<Point | null>(null);
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  // The most fingers down during this touch (a pinch is never a tap), and the last tap, waiting for a second one.
  const fingers = useRef(0);
  const lastTap = useRef<Tap | null>(null);

  function twoFingers(touches: Fingers) {
    const [first, second] = [touches[0], touches[1]];
    return first && second ? touchDistance(point(first), point(second)) : null;
  }

  function onTouchStart(event: TouchEvent<HTMLElement>) {
    setTouching(true);
    fingers.current = Math.max(fingers.current, event.touches.length);
    const distance = twoFingers(event.touches);
    if (distance != null) {
      pinch.current = { distance, scale };
      origin.current = null;
      last.current = null;
      return;
    }
    const first = event.touches[0];
    if (!first) return;
    pinch.current = null;
    origin.current = point(first);
    last.current = point(first);
  }

  function onTouchMove(event: TouchEvent<HTMLElement>) {
    const distance = twoFingers(event.touches);
    if (distance != null && pinch.current) {
      const next = pinchScale(pinch.current.scale, pinch.current.distance, distance);
      const box = event.currentTarget.getBoundingClientRect();
      setScale(next);
      setOffset((current) => clampPan(current, next, box));
      return;
    }
    const first = event.touches[0];
    if (!first || !last.current || scale <= MIN_SCALE) return;
    const here = point(first);
    const box = event.currentTarget.getBoundingClientRect();
    const from = last.current;
    last.current = here;
    setOffset((current) => clampPan({ x: current.x + here.x - from.x, y: current.y + here.y - from.y }, scale, box));
  }

  function onTouchEnd(event: TouchEvent<HTMLElement>) {
    const remaining = event.touches[0];
    if (remaining) {
      // One finger is still down after a pinch. It drags from where it is, and is not the start of a swipe.
      pinch.current = null;
      origin.current = null;
      last.current = point(remaining);
      return;
    }
    setTouching(false);
    const ended = event.changedTouches[0];
    const began = origin.current;
    origin.current = null;
    last.current = null;
    pinch.current = null;
    const most = fingers.current;
    fingers.current = 0;
    if (!ended || !began) {
      lastTap.current = null;
      return;
    }
    noteTap(tapFrom(began, point(ended), event.timeStamp, most));
    const direction = swipeDirection({ dx: ended.clientX - began.x, dy: ended.clientY - began.y }, scale);
    if (direction === 1 && options.hasNext) options.onNext();
    if (direction === -1 && options.hasPrevious) options.onPrevious();
  }

  function noteTap(tap: Tap | null) {
    if (tap && isDoubleTap(lastTap.current, tap)) {
      lastTap.current = null;
      options.onDoubleTap?.();
      return;
    }
    lastTap.current = tap;
  }

  function onTouchCancel() {
    setTouching(false);
    fingers.current = 0;
    lastTap.current = null;
    origin.current = null;
    last.current = null;
    pinch.current = null;
  }

  return {
    touching,
    transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
  };
}
