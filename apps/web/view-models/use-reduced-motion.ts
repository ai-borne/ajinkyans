"use client";

import { useSyncExternalStore } from "react";

// The device setting a visitor uses to ask apps to keep movement to a minimum.
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function canAsk(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function";
}

function subscribe(onChange: () => void): () => void {
  if (!canAsk()) return () => {};
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const wanted = () => canAsk() && window.matchMedia(REDUCED_MOTION_QUERY).matches;

/** True when the visitor has asked their device to reduce motion. False when the device cannot say. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, wanted, () => false);
}
