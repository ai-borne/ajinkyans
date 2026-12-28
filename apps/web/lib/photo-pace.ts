import type { PhotoImageVariant } from "@ajinkyans/core";
import { OPENED_ALERT } from "./alert-limits";
import { isUnusual, type AlertCounters } from "./diagnostics-limit";
import { reportServerError } from "./diagnostics-server";

// The small pictures come by the dozen as somebody scrolls, so only the large ones count as opened.
const SMALL: readonly PhotoImageVariant[] = ["thumb"];

/** Counts a photograph a member opens, and reports a pace nobody looks at photographs at. It refuses nothing and names nobody. */
export async function notePhotoOpened(counters: AlertCounters, memberId: string, variant: string): Promise<void> {
  if ((SMALL as readonly string[]).includes(variant)) return;
  if (await isUnusual(counters, memberId, "opening")) reportServerError({ area: "opening", count: OPENED_ALERT });
}
