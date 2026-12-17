import { pendingItems } from "@/lib/upload-retry";
import type { UploadResult } from "@/lib/upload-outcome";
import { progressIndex, type ProgressRow } from "@/lib/upload-selection";
import { runUploadQueue, type UploadRow } from "./upload-queue";

export type AttemptItem = { id: string; file: File };

export type AttemptResult = {
  saved: Map<string, UploadResult>;
  failed: number;
  sent: number;
};

// Runs one attempt over only the photographs that are not added yet, so a retry never sends an added one again.
// Rows are reported under each photograph's own id, and `saved` holds what the server accepted this time.
export async function runUploadAttempt(options: {
  items: readonly AttemptItem[];
  rows: readonly ProgressRow[];
  prepare: (file: File) => Promise<Blob>;
  upload: (file: File, body: Blob) => Promise<UploadResult>;
  onRow: (row: UploadRow) => void;
  // Called the moment the server accepts a photograph, so an unexpected stop later cannot lose it.
  onSaved?: (id: string, accepted: UploadResult) => void;
  onBusy: (busy: boolean) => void;
}): Promise<AttemptResult> {
  const pending = pendingItems(options.items, options.rows);
  const saved = new Map<string, UploadResult>();
  if (pending.length === 0) return { saved, failed: 0, sent: 0 };
  let failed = 0;
  await runUploadQueue({
    files: pending.map((item) => item.file),
    prepare: options.prepare,
    upload: async (file, body, index) => {
      const accepted = await options.upload(file, body);
      const source = pending[index];
      if (!source) return;
      saved.set(source.id, accepted);
      options.onSaved?.(source.id, accepted);
    },
    onRow: (row) => {
      const source = pending[progressIndex(row.id)];
      const recorded: UploadRow = source ? { ...row, id: source.id } : row;
      options.onRow(recorded);
      if (recorded.status === "error") failed += 1;
    },
    onBusy: options.onBusy,
  });
  return { saved, failed, sent: pending.length };
}
