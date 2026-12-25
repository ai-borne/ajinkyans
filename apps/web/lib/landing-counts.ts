import { isRealCounts, PUBLIC_COUNTS_MIN_ALUMNI, type RealCounts } from "@ajinkyans/core";
import { copy } from "@/content/copy";

/**
 * The landing page's counts line: the copy file's sentence around the two figures public_counts() returned, exactly as
 * returned. Nothing when there is no answer, while fewer alumni have joined than are worth saying, or for any value the parse
 * did not make.
 */
export function countsLine(counts: RealCounts | null): string | null {
  if (!isRealCounts(counts) || counts.alumni < PUBLIC_COUNTS_MIN_ALUMNI) return null;
  return copy.home.counts(counts.alumni, counts.batches);
}
