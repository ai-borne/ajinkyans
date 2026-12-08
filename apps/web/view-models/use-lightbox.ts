"use client";

import { useCallback, useEffect, useState } from "react";
import { lightboxAfterKey } from "./lightbox";

export function useLightbox(count: number) {
  const [index, setIndex] = useState<number | null>(null);

  useEffect(() => {
    if (index == null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Escape") return;
      event.preventDefault();
      setIndex((current) => (current == null ? null : lightboxAfterKey(event.key, current, count)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, index]);

  const open = useCallback((next: number) => {
    setIndex(next >= 0 && next < count ? next : null);
  }, [count]);

  const close = useCallback(() => setIndex(null), []);

  const previous = useCallback(() => {
    setIndex((current) => (current == null ? null : lightboxAfterKey("ArrowLeft", current, count)));
  }, [count]);

  const next = useCallback(() => {
    setIndex((current) => (current == null ? null : lightboxAfterKey("ArrowRight", current, count)));
  }, [count]);

  return {
    index,
    hasPrevious: index != null && index > 0,
    hasNext: index != null && index < count - 1,
    open,
    close,
    previous,
    next,
  };
}
