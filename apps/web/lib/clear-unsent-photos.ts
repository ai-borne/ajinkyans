import { destroyUnsent, inTurn, unsentStorage } from "./unsent-database";
import type { UploadStore } from "./upload-store";

// The one part of UploadStore (lib/upload-store.ts) that a page for somebody signed out needs, on its own because those pages must stay
// light. An app has only one bundle, and hands on its own clear() here.
export const clearUnsentPhotos: UploadStore["clear"] = async () => {
  const storage = unsentStorage();
  try {
    if (storage) await inTurn(storage.locks, () => destroyUnsent(storage.databases));
  } catch {
    // The browser refuses. The next member to sign in removes whatever another left.
  }
};
