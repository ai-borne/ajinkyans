import { copy } from "@/content/copy";
import type { FailureKind } from "./upload-failure";

export type SelectedFile = {
  id: string;
  file: File;
};

export type ProgressRow = {
  id: string;
  status: "uploading" | "done" | "error";
  error: string | null;
  /** What can be done about it, when it did not work. */
  failure?: FailureKind;
};

export type RowStatus = ProgressRow["status"] | "idle";

function stampFrom(id: string): number {
  const stamp = Number(id.split(":")[0]);
  return Number.isInteger(stamp) ? stamp : -1;
}

// The next unused number. `floor` is the highest number ever handed out plus one, so an id is never reused
// after the last photograph in the list is removed.
export function nextStamp(current: readonly { id: string }[], floor = 0): number {
  let next = floor;
  for (const item of current) next = Math.max(next, stampFrom(item.id) + 1);
  return next;
}

export function addSelection(
  current: readonly SelectedFile[],
  incoming: ArrayLike<File>,
  floor = 0,
): SelectedFile[] {
  const files = Array.from(incoming);
  if (files.length === 0) return [...current];
  const start = nextStamp(current, floor);
  return [
    ...current,
    ...files.map((file, offset) => ({
      id: `${start + offset}:${file.name}:${file.size}:${file.lastModified}`,
      file,
    })),
  ];
}

export function removeSelection<T extends { id: string }>(current: readonly T[], id: string): T[] {
  return current.filter((item) => item.id !== id);
}

/** Tags are ignored. A missing tag string does not block submit. */
export function canSubmit(input: {
  fileCount: number;
  turnstileReady: boolean;
  busy: boolean;
  tags?: string | null;
}): boolean {
  return input.fileCount > 0 && input.turnstileReady && !input.busy;
}

export function uploadProgress(input: { done: number; total: number }): string {
  return copy.upload.progress(input.done, input.total);
}

// The one meaning of "added": the server accepted the photograph.
export function isAddedRow(row: { status: string }): boolean {
  return row.status === "done";
}

export function addedCount(rows: readonly { status: string }[]): number {
  return rows.filter(isAddedRow).length;
}

export function applyProgressRow<T extends { id: string }>(rows: readonly T[], row: T): T[] {
  const index = rows.findIndex((item) => item.id === row.id);
  if (index === -1) return [...rows, row];
  const next = rows.slice();
  next[index] = row;
  return next;
}

export function progressRowId(index: number, name: string): string {
  return `${index}:${name}`;
}

export function progressIndex(rowId: string): number {
  const index = Number(rowId.split(":")[0]);
  if (!Number.isInteger(index) || index < 0) return -1;
  return index;
}

export function attachRowStatus<T extends { id: string }>(
  items: readonly T[],
  rows: readonly ProgressRow[],
): (T & { status: RowStatus; error: string | null })[] {
  return items.map((item) => {
    const row = rows.find((entry) => entry.id === item.id);
    return {
      ...item,
      status: row?.status ?? "idle",
      error: row?.status === "error" ? row.error : null,
    };
  });
}
