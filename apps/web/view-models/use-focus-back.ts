"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * For a button that a question takes the place of. Give what comes back to the button: the focus returns to it when the question
 * goes, and never before one was asked.
 */
export function useFocusBack(asking: boolean) {
  const asked = useRef(false);
  useEffect(() => {
    if (asking) asked.current = true;
  }, [asking]);
  return useCallback((button: HTMLButtonElement | null) => {
    if (!button || !asked.current) return;
    asked.current = false;
    button.focus();
  }, []);
}
