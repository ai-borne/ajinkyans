import type { RealCounts } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { countsLine } from "@/lib/landing-counts";

/** Everything the home page says, worked out before it is drawn. Plain values, so a phone app's first screen can use it too. */
export type HomeScreen = {
  readonly title: string;
  readonly lines: readonly string[];
  // The real number of alumni and batches, in words. Null when it is not to be shown, and then its line is not drawn.
  readonly counts: string | null;
  readonly button: string;
  readonly need: { readonly title: string; readonly items: readonly string[] };
};

export function homeScreen({ counts, vouchingEnabled }: { counts: RealCounts | null; vouchingEnabled: boolean }): HomeScreen {
  const { title, lines, need } = copy.home;
  return {
    title,
    lines,
    counts: countsLine(counts),
    button: copy.login.continue,
    need: { title: need.title, items: vouchingEnabled ? [...need.items, need.vouch] : need.items },
  };
}
