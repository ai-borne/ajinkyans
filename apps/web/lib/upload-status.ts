/** What the rest of the app may know of an upload: how many photographs are still to be added, and whether any waits to be tried again. */
export type UploadStatus = { unsent: number; waiting: boolean };

export const NOTHING_SENDING: UploadStatus = { unsent: 0, waiting: false };

let news = NOTHING_SENDING;
const watchers = new Set<{ changed: () => void }>();

/**
 * Told by the upload form (view-models/use-upload.ts) and shown by the band under the header. It is a notice and not the upload's own
 * state: Phase 11's lib/upload-store.ts will own the photographs, and will tell this in the form's place.
 */
export const uploadStatus = {
  now: () => news,
  tell(next: UploadStatus) {
    if (next.unsent === news.unsent && next.waiting === news.waiting) return;
    news = next;
    for (const { changed } of [...watchers]) changed();
  },
  watch(changed: () => void): () => void {
    const watcher = { changed };
    watchers.add(watcher);
    return () => void watchers.delete(watcher);
  },
};
