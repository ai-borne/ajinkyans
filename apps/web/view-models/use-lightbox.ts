"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { afterStepBack, stepBack } from "@/lib/step-back";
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
// The open photograph is known by its id, so it stays open wherever it is when more photographs come in before it. A null id is a
// photograph still on its way: the viewer stops before it, and goes on once it has come.
export function useLightbox({ ids, urlAt }: { ids: readonly (string | null)[]; urlAt: (index: number) => string | null }) {
  const count = ids.length;
  const [openId, setOpenId] = useState<string | null>(null);
  const found = openId == null ? -1 : ids.indexOf(openId);
  const index = found < 0 ? null : found;
  const openRef = useRef<string | null>(null);
  const idsRef = useRef(ids);
  const preloaded = useRef(new Map<string, HTMLImageElement>());

  useEffect(() => {
    openRef.current = openId;
    idsRef.current = ids;
  }, [openId, ids]);

  // Keep the history entry on the open photograph as the viewer moves. While a sheet is over the viewer its own entry
  // is on top, and the viewer cannot move then, so the entry under it is left as it is.
  const shownId = index == null ? null : openId;
  useEffect(() => {
    if (shownId != null && !sheetOnTop()) moveInHistory(window.history, shownId);
  }, [shownId]);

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
      setOpenId(id != null && idsRef.current.includes(id) ? id : null);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const close = useCallback(() => {
    if (openRef.current == null) return;
    // Going back closes the viewer through the popstate above. With no entry of ours to leave, close it directly.
    if (!closeInHistory({ state: window.history.state, back: stepBack })) setOpenId(null);
  }, []);

  const move = useCallback((key: string) => {
    setOpenId((current) => {
      const at = current == null ? -1 : idsRef.current.indexOf(current);
      const next = at < 0 ? null : lightboxAfterKey(key, at, idsRef.current.length);
      return (next == null ? null : idsRef.current[next]) ?? current;
    });
  }, []);

  useEffect(() => {
    if (index == null) return;
    function onKey(event: KeyboardEvent) {
      // A sheet over the viewer (its details) takes Escape and the arrows for itself.
      if (sheetOnTop()) {
        // Unless it is already closing: a second Escape is for the viewer, which closes once the sheet has.
        if (event.key === "Escape" && !event.defaultPrevented && afterStepBack(close)) event.preventDefault();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      move(event.key);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, move, index]);

  const open = useCallback(
    (id: string) => {
      if (!ids.includes(id)) return;
      openInHistory(window.history, id);
      setOpenId(id);
    },
    [ids],
  );

  return {
    index,
    hasPrevious: index != null && ids[index - 1] != null,
    hasNext: index != null && ids[index + 1] != null,
    open,
    close,
    previous: useCallback(() => move("ArrowLeft"), [move]),
    next: useCallback(() => move("ArrowRight"), [move]),
  };
}
