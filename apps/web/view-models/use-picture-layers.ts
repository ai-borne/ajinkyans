"use client";

import { useState } from "react";

/** How each copy of one photograph is getting on, by its address: on its way until it has come or failed. */
export function usePictureLayers() {
  const [outcomes, setOutcomes] = useState<Readonly<Record<string, "come" | "failed">>>({});
  const note = (src: string, outcome: "come" | "failed") => () => setOutcomes((before) => ({ ...before, [src]: outcome }));
  return {
    has: (src: string) => outcomes[src] === "come",
    /** Whether there is still any use in drawing it. */
    usable: (src: string | null): src is string => src != null && outcomes[src] !== "failed",
    handlers: (src: string) => ({ onLoad: note(src, "come"), onError: note(src, "failed") }),
  };
}
