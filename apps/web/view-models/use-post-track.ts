"use client";

import { useRef, useState } from "react";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * Which photograph of a post is on the screen, as the member swipes along them. The browser does the swiping and the stopping
 * (the stylesheet's post-track), so this only looks at where it has got to. An app's own pager would answer the same questions.
 * `onReach` is called as soon as the member goes on, so the rest of the post is there in time.
 */
export function usePostTrack(count: number, onReach: () => void) {
  const track = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [reached, setReached] = useState(0);
  // Fewer photographs than before once one has been removed.
  const at = Math.min(reached, Math.max(0, count - 1));

  function onScroll() {
    const { scrollLeft = 0, clientWidth = 0 } = track.current ?? {};
    if (clientWidth === 0) return;
    if (scrollLeft > 0) onReach();
    setReached(Math.min(count - 1, Math.max(0, Math.round(scrollLeft / clientWidth))));
  }

  function step(by: 1 | -1) {
    const element = track.current;
    element?.scrollTo({ left: element.clientWidth * (at + by), behavior: still ? "instant" : "smooth" });
  }

  return { track, at, onScroll, previous: () => step(-1), next: () => step(1) };
}
