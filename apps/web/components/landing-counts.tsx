import type { RealCounts } from "@ajinkyans/core";
import { countsLine } from "@/lib/landing-counts";

// The real number of alumni and batches, under the landing page's title. It takes only what the database returned
// (RealCounts, made by the parse alone) and draws nothing when there is no figure to show.
export function LandingCounts({ counts }: { counts: RealCounts | null }) {
  const line = countsLine(counts);
  if (!line) return null;
  return (
    <p className="mt-3 text-base font-medium text-text" data-landing-counts="">
      {line}
    </p>
  );
}
