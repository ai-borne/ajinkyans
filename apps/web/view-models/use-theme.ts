"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";
import { applyTheme, DEFAULT_THEME_CHOICE, deviceStorage, readStoredTheme, saveThemeChoice, THEME_STORAGE_KEY, type ThemeChoice } from "@/lib/theme";

// Tells every listener in this tab that the choice changed. (The browser's own "storage" event only reaches other tabs.)
const CHANGED = "ajinkyans-theme-changed";

// The Light / Dark / System choice for the Me tab. The device's storage is the one source of truth. If the browser
// blocks storage, the choice is kept in memory so the page still switches while it stays open.
export function useTheme() {
  const memory = useRef<ThemeChoice | null>(null);

  const subscribe = useCallback((notify: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
      // Another tab changed it: that is now the truth, here too.
      memory.current = null;
      applyTheme(document.documentElement, readStoredTheme(deviceStorage()));
      notify();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGED, notify);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHANGED, notify);
    };
  }, []);

  const choice = useSyncExternalStore(
    subscribe,
    () => memory.current ?? readStoredTheme(deviceStorage()),
    () => DEFAULT_THEME_CHOICE,
  );

  const setChoice = useCallback((next: ThemeChoice) => {
    memory.current = saveThemeChoice(deviceStorage(), next) ? null : next;
    applyTheme(document.documentElement, next);
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  return { choice, setChoice };
}
