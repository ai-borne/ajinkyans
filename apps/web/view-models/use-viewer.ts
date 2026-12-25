"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { connection } from "@/lib/connection";
import { FULL_SIZE_PAST, MAX_SCALE, MIN_SCALE, NO_ZOOM, movedByKey, zoomAround, zoomStep, type Room, type Zoom } from "@/lib/viewer-gestures";
import { sheetOnTop } from "./use-sheet";
import { useViewerGestures } from "./use-viewer-gestures";
import type { ViewerPhoto } from "./viewer-photo";

const MIDDLE = { x: 0, y: 0 };

/**
 * The open viewer's own state: how far the photograph is zoomed and where it has been dragged to, whether its full-size copy is
 * wanted, and whether the controls are shown. Which photograph is open belongs to use-lightbox.ts. The components only draw this.
 */
export function useViewer({
  photo,
  previous,
  next,
  onPrevious,
  onNext,
  onLike,
}: {
  photo: ViewerPhoto;
  previous: ViewerPhoto | null;
  next: ViewerPhoto | null;
  onPrevious: () => void;
  onNext: () => void;
  // What a double tap does, where the screen gives it something to do.
  onLike?: () => void;
}) {
  const { id, size } = photo;
  const stageRef = useRef<HTMLDivElement>(null);
  const [controlsShown, setControlsShown] = useState(true);
  // It belongs to one photograph, so the next one starts at 1x and the last one's full-size copy, the largest thing here, is let go.
  const [view, setView] = useState({ id, zoom: NO_ZOOM, full: false });
  const { zoom, full } = view.id === id ? view : { zoom: NO_ZOOM, full: false };

  const room = useCallback((): Room => {
    const { width, height } = stageRef.current!.getBoundingClientRect();
    return { box: { width, height }, photo: size };
  }, [size]);

  const zoomTo = useCallback(
    (change: (zoom: Zoom) => Zoom) => {
      setView((before) => {
        const now = before.id === id ? before : { id, zoom: NO_ZOOM, full: false };
        const after = change(now.zoom);
        return { id, zoom: after, full: now.full || (after.scale > FULL_SIZE_PAST && !connection().savesData) };
      });
    },
    [id],
  );
  const step = (way: 1 | -1) => {
    const space = room();
    zoomTo((now) => zoomAround(now, zoomStep(now.scale, way), MIDDLE, space));
  };

  // The arrow keys move a photograph that is zoomed, and change it (use-lightbox.ts) when it is not. It is told after
  // the menu, which has its own use for them, and before the window, where the other listens.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const moved = sheetOnTop() || event.defaultPrevented ? null : movedByKey(zoom, event.key, room());
      if (!moved) return;
      event.preventDefault();
      zoomTo(() => moved);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [zoom, room, zoomTo]);

  // A sheet may have opened since the tap. It stands among the controls, so they stay.
  const toggleControls = useCallback(() => setControlsShown((shown) => !shown || sheetOnTop()), []);

  const gestures = useViewerGestures({
    stageRef,
    room,
    zoom,
    onZoom: zoomTo,
    hasPrevious: previous != null,
    hasNext: next != null,
    onPrevious,
    onNext,
    onTap: toggleControls,
    onDoubleTap: onLike,
  });

  return {
    stageRef,
    ...gestures,
    zoom,
    wantsFullSize: full,
    zoomIn: () => step(1),
    zoomOut: () => step(-1),
    canZoomIn: zoom.scale < MAX_SCALE,
    canZoomOut: zoom.scale > MIN_SCALE,
    controlsShown,
    showControls: useCallback(() => setControlsShown(true), []),
  };
}
export type Viewer = ReturnType<typeof useViewer>;
