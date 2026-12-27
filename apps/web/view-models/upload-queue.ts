import { asUploadFailure } from "@/lib/upload-failure";
import { progressRowId, removeSelection, type ProgressRow } from "@/lib/upload-selection";

export type UploadRow = ProgressRow & { name: string };

export const UPLOAD_CONCURRENCY = 2;

type Pictured = { previewUrl: string; copyUrl?: string };

// Lets go of every address of a photograph's pictures.
export function freePictures({ previewUrl, copyUrl }: Pictured, free: (url: string) => void): void {
  free(previewUrl);
  if (copyUrl) free(copyUrl);
}

// Takes one photograph out of a list and lets go of its addresses, so nothing is held for a photograph that is gone.
// The list it was given is not changed.
export function dropPhoto<T extends { id: string } & Pictured>(
  items: readonly T[],
  id: string,
  free: (url: string) => void,
): T[] {
  const removed = items.find((item) => item.id === id);
  if (removed) freePictures(removed, free);
  return removeSelection(items, id);
}

// `Prepared` is whatever preparing a photograph gives, passed on to the upload untouched.
export async function runUploadQueue<Prepared>(options: {
  files: File[];
  prepare: (file: File, index: number) => Promise<Prepared>;
  upload: (file: File, body: Prepared, index: number) => Promise<void>;
  // True once the member has taken that photograph out. It is checked before preparing, after preparing and when
  // preparing fails, so a removed photograph is never sent and never reported as failed.
  cancelled?: (index: number) => boolean;
  onRow: (row: UploadRow) => void;
  onBusy: (busy: boolean) => void;
}): Promise<void> {
  options.onBusy(true);
  let cursor = 0;
  try {
    const width = Math.min(UPLOAD_CONCURRENCY, options.files.length);
    await Promise.all(
      Array.from({ length: width }, async () => {
        while (cursor < options.files.length) {
          const index = cursor;
          cursor += 1;
          const file = options.files[index];
          if (!file) return;
          if (options.cancelled?.(index)) continue;
          const row: UploadRow = {
            id: progressRowId(index, file.name),
            name: file.name,
            status: "uploading",
            error: null,
          };
          options.onRow(row);
          try {
            const body = await options.prepare(file, index);
            if (options.cancelled?.(index)) continue;
            await options.upload(file, body, index);
            options.onRow({ ...row, status: "done", error: null });
          } catch (error) {
            if (options.cancelled?.(index)) continue;
            const { kind, message } = asUploadFailure(error);
            options.onRow({ ...row, status: "error", error: message, failure: kind });
          }
        }
      }),
    );
  } finally {
    options.onBusy(false);
  }
}
