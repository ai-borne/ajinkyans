import { PHOTO_IMAGE_VARIANTS, type PhotoCopies } from "@ajinkyans/core";
import { timed } from "./server-timing";

// Where a photograph's files are kept. The upload steps see only this, never how storage is reached.
export type PhotoStore = {
  put: (key: string, bytes: Uint8Array) => Promise<void>;
  remove: (keys: string[]) => Promise<void>;
};

// Removes files that belong to no saved photograph. A failure here is not the member's problem, so it is not raised.
export async function discardPhotoCopies(store: PhotoStore, keys: PhotoCopies<string>): Promise<void> {
  await store.remove(Object.values(keys)).catch(() => undefined);
}

// Writes the three copies at the same time. If one fails, it waits for the others and then removes all three, so a write
// that finishes late cannot leave a file behind. The wait is timed as its own step, "r2-save", because the three writes'
// own times ("r2-write") overlap and add up to more than it took.
export async function storePhotoCopies(store: PhotoStore, keys: PhotoCopies<string>, copies: PhotoCopies<Uint8Array>): Promise<boolean> {
  const writes = await timed("r2-save", "", () => Promise.allSettled(PHOTO_IMAGE_VARIANTS.map((name) => store.put(keys[name], copies[name]))));
  if (writes.every((write) => write.status === "fulfilled")) return true;
  await discardPhotoCopies(store, keys);
  return false;
}
