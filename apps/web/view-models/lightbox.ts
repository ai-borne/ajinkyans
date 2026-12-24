export function lightboxAfterKey(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  if (key === "Escape") return null;
  if (key === "ArrowRight") return Math.min(count - 1, index + 1);
  if (key === "ArrowLeft") return Math.max(0, index - 1);
  return index;
}

// The photographs worth loading ahead of time: the next one first, since that is where most people go, then the previous.
export function lightboxPreloadIndexes(index: number, count: number): number[] {
  if (!Number.isInteger(index) || index < 0 || index >= count) return [];
  return [index + 1, index - 1].filter((candidate) => candidate >= 0 && candidate < count);
}

// What the viewer writes into the browser's history: the photograph's id and nothing else. Never a URL, a name or a caption.
const STATE_KEY = "lightbox";
const ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

export type LightboxHistoryState = { lightbox: string };

export function lightboxHistoryState(id: string): LightboxHistoryState {
  return { [STATE_KEY]: id };
}

// Reads an id back out of a history state. The router adds its own keys beside ours, so only ours is read, and only
// when it is a plain id. Anything else means no photograph is open.
export function openedPhotoId(state: unknown): string | null {
  if (typeof state !== "object" || state === null || Array.isArray(state)) return null;
  const id = (state as Record<string, unknown>)[STATE_KEY];
  return typeof id === "string" && ID_SHAPE.test(id) ? id : null;
}

export type HistoryLike = {
  readonly state: unknown;
  pushState(state: unknown, unused: string): void;
  replaceState(state: unknown, unused: string): void;
  back(): void;
};

// Opening adds one entry, so the back button has something of ours to go back from. If our entry is already the
// current one (a reload keeps it), it is rewritten instead of stacking a second.
export function openInHistory(history: HistoryLike, id: string): void {
  if (openedPhotoId(history.state) == null) history.pushState(lightboxHistoryState(id), "");
  else history.replaceState(lightboxHistoryState(id), "");
}

// Moving to another photograph rewrites the current entry. It never adds one, so one press of back always closes the viewer.
export function moveInHistory(history: HistoryLike, id: string): void {
  const current = openedPhotoId(history.state);
  if (current === id) return;
  if (current == null) history.pushState(lightboxHistoryState(id), "");
  else history.replaceState(lightboxHistoryState(id), "");
}

// Closing goes back out of our entry, the same step as the back button. False means there was no entry of ours to leave.
export function closeInHistory(history: Pick<HistoryLike, "state" | "back">): boolean {
  if (openedPhotoId(history.state) == null) return false;
  history.back();
  return true;
}

// Leaving the viewer from inside its details sheet, as after removing the photograph: one step back out of the sheet's
// entry and one out of the viewer's, in a single move, so both close together and no entry of ours is left behind.
export function leaveViewerAndSheet(history: { go(delta: number): void }): void {
  history.go(-2);
}
