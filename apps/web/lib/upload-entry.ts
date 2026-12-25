import { MEMBER_PATHS } from "./member-nav";
import { uploadBatchPrefill } from "./upload-batch";

// Adding a photograph happens in a sheet over any member page. The floating button opens it where the member is. Every other way in (an
// empty batch, a new profile, the old /upload address) builds an address here that opens it over Me, and Me reads it back here, so the
// two cannot drift apart.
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
  return `${MEMBER_PATHS.me}?${query.toString()}`;
}

/** The old /upload address: on to Me's upload sheet, keeping only a valid batch year. Always a path on this site. */
export function uploadRedirect(searchParams: Query, now = new Date()): string {
  return uploadEntryHref(validBatch(single(searchParams[BATCH]), now), now);
}

/** What Me's address asks for: whether to open the upload sheet, and the batch to fill in. */
export type AddRequest = { open: boolean; batchYear: number | null };

export function addRequest(searchParams: Query, now = new Date()): AddRequest {
  return { open: single(searchParams[ADD]) === "1", batchYear: validBatch(single(searchParams[BATCH]), now) };
}

const BATCH_PAGE = /^\/batch\/(\d{4})$/;

/**
 * The floating Add button: on the Feed, a Batch page and Me, and nowhere else. It opens the sheet over the page with the batch shown
 * there, if any. `href` leads to the same sheet, for a tap that comes before the script does.
 */
export function uploadFab(pathname: string, now = new Date()): { batchYear: number | null; href: string } | null {
  const batchYear = validBatch(BATCH_PAGE.exec(pathname)?.[1] ?? null, now);
  if (batchYear == null && pathname !== MEMBER_PATHS.feed && pathname !== MEMBER_PATHS.me) return null;
  return { batchYear, href: uploadEntryHref(batchYear, now) };
}
