"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * Whether the browser has given every photograph of a list its place. Give the ref to the list's box, and take away what stands
 * after the list only once this says yes: it does so before anything is drawn. Safari measures the page once before the new
 * squares of a grid have any height, so with the end already gone the page is too short for a moment, and a member at the end is
 * pulled back up.
 */
export function useLaidOut(count: number): { box: RefObject<HTMLDivElement | null>; laidOut: boolean } {
  const box = useRef<HTMLDivElement | null>(null);
  const [placed, setPlaced] = useState(count);
  useLayoutEffect(() => {
    if (placed === count) return;
    // Asking for the size is what makes the browser give them their place.
    box.current?.getBoundingClientRect();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the second drawing has to follow the measuring, before the screen is drawn
    setPlaced(count);
  }, [placed, count]);
  return { box, laidOut: placed >= count };
}
