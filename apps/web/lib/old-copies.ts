import { deviceStorage } from "./theme";

/**
 * Before December 2026 the browser's own cache was told to keep each photograph for a year. Those copies are cleared here, once
 * on each device, by asking for an answer that tells the browser to. The last of them expires in December 2027: this file, its
 * route and its two callers can go then.
 */
export const OLD_COPIES_PATH = "/api/v1/device/old-copies";

export const OLD_COPIES_CLEARED = "ajinkyans-old-copies-cleared";

type World = {
  settings: Pick<Storage, "getItem" | "setItem"> | null;
  // Whether the app has been opened on this device before. A new visitor has no old copies, and is not asked to wait.
  visitedBefore: boolean;
  ask: (path: string) => Promise<{ ok: boolean }>;
};

function thisBrowser(): World {
  return {
    settings: deviceStorage(),
    visitedBefore: "serviceWorker" in navigator && navigator.serviceWorker.controller != null,
    ask: (path) => fetch(path, { method: "POST" }),
  };
}

export async function clearOldCopies({ settings, visitedBefore, ask }: World = thisBrowser()): Promise<void> {
  try {
    if (!settings || !visitedBefore || settings.getItem(OLD_COPIES_CLEARED)) return;
    const answer = await ask(OLD_COPIES_PATH);
    if (answer.ok) settings.setItem(OLD_COPIES_CLEARED, new Date().toISOString());
  } catch {
    // Offline, or storage refused. Nothing is noted, so the next visit tries again.
  }
}
