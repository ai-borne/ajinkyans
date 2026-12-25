import { MEMBER_PATHS } from "./member-nav";
import { uploadBatchPrefill } from "./upload-batch";

/** One of the three screens of photographs: the batch it is of, if it is one batch's, and whether it has filters. */
export type PhotoPage = { batchYear: number | null; filters: boolean };

const BATCH_PAGE = /^\/batch\/(\d{4})$/;

/** The Feed, a Batch page or Me, and nothing for any other address. The Add button and the top bar's buttons are on these. */
export function photoPage(pathname: string, now = new Date()): PhotoPage | null {
  if (pathname === MEMBER_PATHS.feed) return { batchYear: null, filters: true };
  if (pathname === MEMBER_PATHS.me) return { batchYear: null, filters: false };
  const batchYear = uploadBatchPrefill(BATCH_PAGE.exec(pathname)?.[1] ?? null, now);
  return batchYear == null ? null : { batchYear, filters: true };
}
