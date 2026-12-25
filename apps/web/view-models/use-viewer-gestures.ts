"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import {
  DOUBLE_TAP_MS,
  MIN_SCALE,
  TAP_MAX_TRAVEL,
  clampPan,
  drawnSize,
  isDoubleTap,
  pinched,
  pulled,
  settled,
  swipeDirection,
  tapFrom,
  touchDistance,
  wheelScale,
  zoomAround,
  type Point,
  type Room,
  type Tap,
  type TwoFingers,
  type Zoom,
} from "@/lib/viewer-gestures";

// What one touch has been so far. It begins again whenever a finger is added or lifted.
type Hold = {
  from: Point;
  at: number;
  zoom: Zoom;
  // The most fingers down since the first one: a pinch is never a tap or a swipe.
  most: number;
  fingers: TwoFingers | null;
  // Which way a finger on a photograph at 1x set off. A swipe stays a swipe, however it wanders after.
  way: "not yet" | "across" | "other";
};

type StagePointer = PointerEvent<HTMLElement>;

/**
 * Fingers, a mouse and a wheel on the open photograph. One finger carries a photograph at 1x sideways and drags a zoomed one, two
 * fingers and the wheel zoom about where they are, one tap calls onTap and two quick ones onDoubleTap. The maths is in
 * lib/viewer-gestures.ts; this only follows the pointers and hands the result on.
 */
export function useViewerGestures(options: {
  stageRef: RefObject<HTMLElement | null>;
  room: () => Room;
  zoom: Zoom;
  onZoom: (change: (zoom: Zoom) => Zoom) => void;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onTap: () => void;
  onDoubleTap?: () => void;
}) {
  const { stageRef, room, zoom, onZoom } = options;
  // How far the photograph has been carried sideways, and whether something is holding it.
  const [drag, setDrag] = useState(0);
  const [held, setHeld] = useState(false);
  const down = useRef(new Map<number, Point>());
  const hold = useRef<Hold | null>(null);
  // The last tap, waiting for a second one, and what happens if none comes.
  const lastTap = useRef<Tap | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);

  /** Where a pointer is, measured from the middle of the stage. */
  function spot(event: { clientX: number; clientY: number }): Point {
    const box = stageRef.current!.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  }

  function begin(at: number, most: number) {
    const [first, second] = [...down.current.values()];
    if (first) hold.current = { from: first, at, zoom, most, fingers: second ? [first, second] : null, way: "not yet" };
  }

  function onPointerDown(event: StagePointer) {
    if (event.pointerType === "mouse") {
      if (event.button !== 0) return;
      // A finger's touch stays with the stage by itself. A mouse has to be asked, or it is lost over a button.
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    down.current.set(event.pointerId, spot(event));
    begin(event.timeStamp, Math.max(hold.current?.most ?? 0, down.current.size));
    setHeld(true);
  }

  function onPointerMove(event: StagePointer) {
    const now = hold.current;
    if (!now || !down.current.has(event.pointerId)) return;
    down.current.set(event.pointerId, spot(event));
    const [first, second] = [...down.current.values()] as [Point, Point?];
    if (now.fingers && second) {
      const start = { zoom: now.zoom, fingers: now.fingers };
      const next = pinched(start, [first, second], room());
      setDrag(0);
      onZoom(() => next);
      return;
    }
    const [dx, dy] = [first.x - now.from.x, first.y - now.from.y];
    if (now.zoom.scale > MIN_SCALE) {
      const { box, photo } = room();
      const { scale, offset } = now.zoom;
      const next = { scale, offset: clampPan({ x: offset.x + dx, y: offset.y + dy }, scale, box, drawnSize(box, photo)) };
      onZoom(() => next);
      return;
    }
    if (now.way === "not yet" && touchDistance(first, now.from) > TAP_MAX_TRAVEL) now.way = now.most === 1 && Math.abs(dx) >= Math.abs(dy) ? "across" : "other";
    if (now.way === "across") setDrag(pulled({ dx, dy: 0 }, options));
  }

  function onPointerUp(event: StagePointer) {
    const now = hold.current;
    if (!now || !down.current.delete(event.pointerId)) return;
    if (now.fingers) onZoom(settled);
    if (down.current.size > 0) {
      // One finger is still down after a pinch. It drags from where it is, and is not the start of a swipe.
      begin(event.timeStamp, now.most);
      return;
    }
    letGo();
    const end = spot(event);
    noteTap(tapFrom(now.from, end, event.timeStamp, now.most));
    const way = now.way === "across" ? swipeDirection({ dx: end.x - now.from.x, dy: 0, ms: event.timeStamp - now.at }) : 0;
    if (way === 1 && options.hasNext) options.onNext();
    if (way === -1 && options.hasPrevious) options.onPrevious();
  }

  function letGo() {
    down.current.clear();
    hold.current = null;
    setDrag(0);
    setHeld(false);
  }

  function onPointerCancel() {
    lastTap.current = null;
    letGo();
  }

  function noteTap(tap: Tap | null) {
    if (tap && isDoubleTap(lastTap.current, tap)) {
      clearTimeout(waiting.current);
      lastTap.current = null;
      options.onDoubleTap?.();
      return;
    }
    lastTap.current = tap;
    if (!tap) return;
    clearTimeout(waiting.current);
    waiting.current = setTimeout(options.onTap, DOUBLE_TAP_MS);
  }

  // Added by hand, because React's own wheel handler may not stop the browser from zooming or scrolling the page.
  const onWheel = useRef<(event: WheelEvent) => void>(undefined);
  useEffect(() => {
    onWheel.current = (event) => {
      event.preventDefault();
      const [at, space] = [spot(event), room()];
      onZoom((now) => settledOut(now, zoomAround(now, wheelScale(now.scale, event), at, space)));
    };
  });
  useEffect(() => {
    const stage = stageRef.current;
    const turned = (event: WheelEvent) => onWheel.current?.(event);
    stage?.addEventListener("wheel", turned, { passive: false });
    return () => stage?.removeEventListener("wheel", turned);
  }, [stageRef]);

  return { drag, held, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } };
}

/** Turning back towards 1x ends there. Turning away from it must be able to leave it, however small the first turn. */
const settledOut = (before: Zoom, after: Zoom): Zoom => (after.scale < before.scale ? settled(after) : after);
