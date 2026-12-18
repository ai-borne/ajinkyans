"use client";

import { useEffect, useLayoutEffect, useState } from "react";

// Measuring before the browser paints means the first frame already has the right layout. On the server there is
// nothing to measure and no paint, so the plain effect (which never runs there) avoids a warning.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The width of an element, kept up to date as the window or the page around it changes size. Give `attach` to the
 * element. The width is 0 until the element has been measured. A browser that cannot watch an element is measured
 * once and again whenever the window is resized.
 */
export function useElementWidth<T extends HTMLElement>() {
  const [element, attach] = useState<T | null>(null);
  const [width, setWidth] = useState(0);

  useBeforePaint(() => {
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [element]);

  return { attach, width };
}
