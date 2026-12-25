import type { RealCounts } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { countsLine } from "@/lib/landing-counts";

/** Everything the home page says, worked out before it is drawn. Plain values, so a phone app's first screen can use it too. */
export type HomeScreen = {
  readonly title: string;
  // The real number of alumni and batches, in words. Null when it is not to be shown, and then its line is not drawn.
  readonly counts: string | null;
  readonly button: string;
  readonly line: string;
};

export function homeScreen(counts: RealCounts | null): HomeScreen {
  return { title: copy.home.title, counts: countsLine(counts), button: copy.login.continue, line: copy.home.line };
}
