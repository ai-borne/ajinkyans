"use client";

import { useCallback, useRef, useState } from "react";
import { useDrawnByServer } from "./use-drawn-by-server";
import { useReducedMotion } from "./use-reduced-motion";

// A picture that is here this soon was on the phone already. A slower one came over the line.
export const AT_ONCE_MS = 100;

/**
 * When a tile's picture is ready to be seen. The tile starts see-through, over its soft colour, and the picture fades
 * in once it has loaded. One that is there at once does not fade: coming back to a tab, that would only be a wait. Nor does
 * any for a visitor who has asked for reduced motion.
 * A picture that fails to load is revealed too, so the browser can show its description in the reserved box. A tile that came
 * in the server's HTML is never see-through: its picture may be there long before this script is, and must not wait for it.
 */
export function useTileReveal(url: string | null) {
  const reducedMotion = useReducedMotion();
  const drawnByServer = useDrawnByServer();
  const atOnce = reducedMotion || drawnByServer;
  // The address that has finished loading. A new address starts hidden again and fades in on its own.
  const [settled, setSettled] = useState<{ url: string | null; atOnce: boolean }>({ url: null, atOnce: false });
  const askedAt = useRef(0);
  const settle = useCallback(() => setSettled({ url, atOnce: performance.now() - askedAt.current < AT_ONCE_MS }), [url]);
  // A picture the browser already had has loaded before React could listen for it. Give `watch` to the picture.
  const watch = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return;
      askedAt.current = performance.now();
      if (image.complete && image.naturalWidth > 0) setSettled({ url, atOnce: true });
    },
    [url],
  );
  const here = url != null && settled.url === url;
  return { visible: atOnce || here, fades: !(atOnce || (here && settled.atOnce)), watch, onLoad: settle, onError: settle };
}
