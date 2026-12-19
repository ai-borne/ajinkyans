import { uploadBatchPrefill } from "./upload-batch";

// Adding a photograph happens in Me, in a sheet. Every way in (the Feed's Add button, an empty archive, a new profile,
// the old /upload address) builds its address here, and Me reads it back here, so the two cannot drift apart.
const ME = "/me";
const ADD = "add";
const BATCH = "batch";

type Query = Record<string, string | string[] | undefined>;

// A query value given exactly once, or nothing. A value given twice is dropped rather than guessed at.
function single(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

// Four digits inside the batch years, or nothing. Anything else in the value drops it, so no other text is carried.
function validBatch(raw: string | null, now: Date): number | null {
  if (raw == null || !/^\d{4}$/.test(raw)) return null;
  return uploadBatchPrefill(raw, now);
}

export function uploadEntryHref(batchYear: number | null, now = new Date()): string {
  const year = batchYear != null && Number.isInteger(batchYear) ? validBatch(String(batchYear), now) : null;
  const query = new URLSearchParams({ [ADD]: "1" });
  if (year != null) query.set(BATCH, String(year));
  return `${ME}?${query.toString()}`;
}

/** The old /upload address: on to Me's upload sheet, keeping only a valid batch year. Always a path on this site. */
export function uploadRedirect(searchParams: Query, now = new Date()): string {
  return uploadEntryHref(validBatch(single(searchParams[BATCH]), now), now);
}

/** What Me's address asks for: whether to open the upload sheet, and the batch to fill in. */
export function addRequest(searchParams: Query, now = new Date()): { open: boolean; batchYear: number | null } {
  return { open: single(searchParams[ADD]) === "1", batchYear: validBatch(single(searchParams[BATCH]), now) };
}

/** The Feed's floating Add button: shown on the Feed only, carrying the batch the Feed is showing. */
export function uploadFabHref(pathname: string, batchYear: number | null, now = new Date()): string | null {
  return pathname === "/archive" ? uploadEntryHref(batchYear, now) : null;
}
