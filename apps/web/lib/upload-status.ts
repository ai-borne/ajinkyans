/** What the rest of the app may know of an upload. */
export type UploadStatus = {
  /** Photographs on their way, or waiting to go by themselves. */
  unsent: number;
  /** Whether any of those did not get through and waits to be tried again. */
  waiting: boolean;
  /** Nothing more goes until the member has passed a check, in the sheet. */
  check: boolean;
  /** How many there are in this upload, the ones already added included. */
  total: number;
  /** Not added, and nothing more happens until the member asks for it. */
  stopped: number;
  /** Could not be added, and never can be as they are. Each has its reason in the sheet. */
  refused: number;
  /** Every photograph that is not added yet is kept on the device, so the app can be closed. */
  kept: boolean;
};

export const NOTHING_SENDING: UploadStatus = { unsent: 0, waiting: false, check: false, total: 0, stopped: 0, refused: 0, kept: false };

const PARTS = Object.keys(NOTHING_SENDING) as (keyof UploadStatus)[];

let news = NOTHING_SENDING;
const watchers = new Set<{ changed: () => void }>();

/**
 * Told by the upload (view-models/use-upload.ts), shown by the band under the header, and asked at sign-out. It is a notice and not the
 * upload's own state: the photographs belong to that view-model, and on the device to lib/upload-store.ts.
 */
export const uploadStatus = {
  now: () => news,
  tell(next: UploadStatus) {
    if (PARTS.every((part) => next[part] === news[part])) return;
    news = next;
    for (const { changed } of [...watchers]) changed();
  },
  watch(changed: () => void): () => void {
    const watcher = { changed };
    watchers.add(watcher);
    return () => void watchers.delete(watcher);
  },
};
