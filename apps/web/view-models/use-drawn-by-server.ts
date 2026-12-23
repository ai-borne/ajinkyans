"use client";

import { useState, useSyncExternalStore } from "react";

const never = () => () => undefined;

/** True for good when what calls it came in the server's HTML, and false when this browser drew it first. */
export function useDrawnByServer(): boolean {
  // React gives the server's answer while it takes over the server's HTML, and the browser's ever after, so the first is kept.
  const takingOver = useSyncExternalStore(never, () => false, () => true);
  const [drawnByServer] = useState(takingOver);
  return drawnByServer;
}
