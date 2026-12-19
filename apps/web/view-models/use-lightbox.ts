"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sheetOnTop } from "./use-sheet";
import {
  closeInHistory,
  lightboxAfterKey,
  lightboxPreloadIndexes,
  moveInHistory,
  openInHistory,
  openedPhotoId,
} from "./lightbox";

// How many preloaded pictures are kept in hand. Older ones are let go, so a long browse does not hold them all.
const KEEP_PRELOADED = 6;

// The photo viewer's state: which photograph is open, how it moves, and how it ties into the browser's history.
// Opening adds one history entry that holds only the photograph's id. Moving rewrites that entry, so the back
// button, Escape and the close button all take the same one step back and close the viewer.
export function useLightbox({ ids, urlAt }: { ids: readonly string[]; urlAt: (index: number) => string | null }) {
  const count = ids.length;
  const [index, setIndex] = useState<number | null>(null);
  const indexRef = useRef<number | null>(null);
  const idsRef = useRef(ids);
  const preloaded = useRef(new Map<string, HTMLImageElement>());

  useEffect(() => {
    indexRef.current = index;
    idsRef.current = ids;
  }, [index, ids]);

  // Keep the history entry on the open photograph as the viewer moves. While a sheet is over the viewer its own entry
  // is on top, and the viewer cannot move then, so the entry under it is left as it is.
  useEffect(() => {
    if (index == null || sheetOnTop()) return;
    const id = ids[index];
    if (id) moveInHistory(window.history, id);
  }, [index, ids]);

  // Load the neighbours' pictures ahead of time, so a swipe or an arrow shows the next photograph at once.
  useEffect(() => {
    if (index == null) return;
    for (const neighbour of lightboxPreloadIndexes(index, count)) {
      const url = urlAt(neighbour);
      if (!url || preloaded.current.has(url)) continue;
      const image = new Image();
      image.decoding = "async";
      image.src = url;
      preloaded.current.set(url, image);
      if (preloaded.current.size > KEEP_PRELOADED) {
        const oldest = preloaded.current.keys().next().value;
        if (oldest !== undefined) preloaded.current.delete(oldest);
      }
    }
  }, [index, count, urlAt]);

  // The back and forward buttons. A state that names a photograph in the list opens it; anything else closes the viewer.
  useEffect(() => {
    function onPopState(event: PopStateEvent) {
      const id = openedPhotoId(event.state);
      const found = id == null ? -1 : idsRef.current.indexOf(id);
      setIndex(found >= 0 ? found : null);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const close = useCallback(() => {
    if (indexRef.current == null) return;
    // Going back closes the viewer through the popstate above. With no entry of ours to leave, close it directly.
    if (!closeInHistory(window.history)) setIndex(null);
  }, []);

  useEffect(() => {
    if (index == null) return;
    function onKey(event: KeyboardEvent) {
      // A sheet over the viewer (its details) takes Escape and the arrows for itself.
      if (sheetOnTop()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      setIndex((current) => (current == null ? null : lightboxAfterKey(event.key, current, count)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, count, index]);

  const open = useCallback(
    (next: number) => {
      const id = ids[next];
      if (!Number.isInteger(next) || id === undefined) return;
      openInHistory(window.history, id);
      setIndex(next);
    },
    [ids],
  );

  const goTo = useCallback(
    (next: number) => {
      if (Number.isInteger(next) && next >= 0 && next < count) setIndex((current) => (current == null ? null : next));
    },
    [count],
  );

  const previous = useCallback(() => {
    setIndex((current) => (current == null ? null : lightboxAfterKey("ArrowLeft", current, count)));
  }, [count]);

  const next = useCallback(() => {
    setIndex((current) => (current == null ? null : lightboxAfterKey("ArrowRight", current, count)));
  }, [count]);

  return {
    index,
    hasPrevious: index != null && index > 0,
    hasNext: index != null && index < count - 1,
    open,
    close,
    goTo,
    previous,
    next,
  };
}
