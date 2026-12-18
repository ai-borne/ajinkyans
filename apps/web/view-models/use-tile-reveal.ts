"use client";

import { useCallback, useState } from "react";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * When a tile's picture is ready to be seen. The tile starts see-through, over its soft colour, and the picture fades
 * in once it has loaded. A visitor who has asked for reduced motion gets the picture at once, with no fade.
 * A picture that fails to load is revealed too, so the browser can show its description in the reserved box.
 */
export function useTileReveal(url: string | null) {
  const reducedMotion = useReducedMotion();
  // The address that has finished loading. A new address starts hidden again and fades in on its own.
  const [settled, setSettled] = useState<string | null>(null);
  const settle = useCallback(() => setSettled(url), [url]);
  // A picture the browser already had has loaded before React could listen for it. Give `watch` to the picture.
  const watch = useCallback(
    (image: HTMLImageElement | null) => {
      if (image && image.complete && image.naturalWidth > 0) setSettled(url);
    },
    [url],
  );
  return { visible: reducedMotion || (url != null && settled === url), fades: !reducedMotion, watch, onLoad: settle, onError: settle };
}
