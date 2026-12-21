import { isRealCounts, type RealCounts } from "@ajinkyans/core";
import { copy } from "@/content/copy";

/**
 * The landing page's counts line: the copy file's sentence around the two figures public_counts() returned, exactly as
 * returned. Nothing when there is no answer, when nobody has joined yet, or for any value the parse did not make.
 */
export function countsLine(counts: RealCounts | null): string | null {
  if (!isRealCounts(counts) || counts.alumni === 0 || counts.batches === 0) return null;
  return copy.home.counts(counts.alumni, counts.batches);
}
