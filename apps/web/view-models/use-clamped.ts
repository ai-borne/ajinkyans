"use client";

import { useCallback, useState } from "react";

/** Words kept to a few lines until they are opened. `clamped` is true only where they need more than those lines. */
export function useClamped() {
  const [clamped, setClamped] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useCallback(
    (element: HTMLElement | null) => {
      // Open words are not cut, so there is nothing to measure: they were too long, and still are.
      if (!element || open) return;
      const measure = () => setClamped(element.scrollHeight > element.clientHeight);
      measure();
      if (typeof ResizeObserver === "undefined") return;
      const watcher = new ResizeObserver(measure);
      watcher.observe(element);
      return () => watcher.disconnect();
    },
    [open],
  );
  return { ref, clamped, open, toggle: () => setOpen((now) => !now) };
}
