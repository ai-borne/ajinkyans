import { copy } from "../content/copy/index.ts";
import type { UploadResult } from "../lib/upload-outcome.ts";
import type { ProgressRow } from "../lib/upload-selection.ts";
import type { AttemptItem } from "./upload-attempt.ts";
import type { UploadRow } from "./upload-queue.ts";

// Shared by the upload attempt tests. Not a test file itself.
export function item(index: number, name: string): AttemptItem {
  return { id: `${index}:${name}:3:1`, file: new File([Uint8Array.from([1, 2, 3])], name, { type: "image/jpeg" }) };
}

export function result(name: string): UploadResult {
  return { id: `saved-${name}`, moderation: "clear" };
}

export function done(source: AttemptItem): ProgressRow {
  return { id: source.id, status: "done", error: null };
}

export function failedRow(source: AttemptItem): ProgressRow {
  return { id: source.id, status: "error", error: copy.upload.failed };
}

export function harness(failNames: string[] = []) {
  const prepared: string[] = [];
  const uploaded: string[] = [];
  const rows: UploadRow[] = [];
  const busy: boolean[] = [];
  const base = {
    prepare: async (file: File) => {
      prepared.push(file.name);
      return file;
    },
    upload: async (file: File) => {
      if (failNames.includes(file.name)) throw new Error(copy.upload.failed);
      uploaded.push(file.name);
      return result(file.name);
    },
    onRow: (row: UploadRow) => rows.push(row),
    onBusy: (value: boolean) => busy.push(value),
  };
  return { base, prepared, uploaded, rows, busy };
}
