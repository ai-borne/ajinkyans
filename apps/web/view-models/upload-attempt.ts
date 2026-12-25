import { isRefusedRow, pendingItems } from "@/lib/upload-retry";
import type { UploadResult } from "@/lib/upload-outcome";
import { progressIndex, type ProgressRow } from "@/lib/upload-selection";
import { runUploadQueue, type UploadRow } from "./upload-queue";

export type AttemptItem = { id: string; file: File };

export type AttemptResult = {
  saved: Map<string, UploadResult>;
  /** Not added, and worth sending again. */
  failed: number;
  /** Not added, and never can be as they are. */
  refused: number;
  sent: number;
};

// Runs one attempt over only the photographs that are not added yet, so a retry never sends an added one again.
// Rows are reported under each photograph's own id, and `saved` holds what the server accepted this time.
export async function runUploadAttempt<Prepared>(options: {
  items: readonly AttemptItem[];
  rows: readonly ProgressRow[];
  prepare: (file: File, id: string) => Promise<Prepared>;
  // `id` is the photograph's own id, the same on every attempt, so the caller can send the same upload key on a retry.
  upload: (file: File, body: Prepared, id: string) => Promise<UploadResult>;
  // True once the member took that photograph out during the attempt. It is then skipped, not sent and not counted as failed.
  isRemoved?: (id: string) => boolean;
  onRow: (row: UploadRow) => void;
  // Called the moment the server accepts a photograph, so an unexpected stop later cannot lose it.
  onSaved?: (id: string, accepted: UploadResult) => void;
  onBusy: (busy: boolean) => void;
}): Promise<AttemptResult> {
  const pending = pendingItems(options.items, options.rows);
  const saved = new Map<string, UploadResult>();
  if (pending.length === 0) return { saved, failed: 0, refused: 0, sent: 0 };
  let failed = 0;
  let refused = 0;
  await runUploadQueue({
    files: pending.map((item) => item.file),
    prepare: (file, index) => options.prepare(file, pending[index]?.id ?? ""),
    upload: async (file, body, index) => {
      const source = pending[index];
      if (!source) return;
      const accepted = await options.upload(file, body, source.id);
      saved.set(source.id, accepted);
      options.onSaved?.(source.id, accepted);
    },
    cancelled: (index) => {
      const source = pending[index];
      return source ? (options.isRemoved?.(source.id) ?? false) : false;
    },
    onRow: (row) => {
      const source = pending[progressIndex(row.id)];
      const recorded: UploadRow = source ? { ...row, id: source.id } : row;
      options.onRow(recorded);
      if (isRefusedRow(recorded)) refused += 1;
      else if (recorded.status === "error") failed += 1;
    },
    onBusy: options.onBusy,
  });
  return { saved, failed, refused, sent: pending.length };
}
