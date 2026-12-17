import { progressRowId } from "@/lib/upload-selection";

export type UploadRow = {
  id: string;
  name: string;
  status: "uploading" | "done" | "error";
  error: string | null;
};

export const UPLOAD_CONCURRENCY = 2;

export async function runUploadQueue(options: {
  files: File[];
  prepare: (file: File) => Promise<Blob>;
  upload: (file: File, body: Blob, index: number) => Promise<void>;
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
          const row: UploadRow = {
            id: progressRowId(index, file.name),
            name: file.name,
            status: "uploading",
            error: null,
          };
          options.onRow(row);
          try {
            const body = await options.prepare(file);
            await options.upload(file, body, index);
            options.onRow({ ...row, status: "done", error: null });
          } catch (error) {
            const message = error instanceof Error ? error.message : "";
            options.onRow({ ...row, status: "error", error: message || null });
          }
        }
      }),
    );
  } finally {
    options.onBusy(false);
  }
}
