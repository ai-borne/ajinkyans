import type { ShareHeader } from "@ajinkyans/core";
import { copy } from "@/content/copy";

export type SharedHeaderInput = Omit<ShareHeader, "sharerPassoutYear"> & { sharerPassoutYear: number | null };

const isYear = (value: number | null): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

/**
 * The words at the top of a family link's page: what is shared ("Photographs of the 1995 batch") and who shared it
 * ("Shared by Ravi, Batch of 1998"). Only the sharer's name and pass-out year are known here; a missing year leaves the
 * batch part out, and a blank name is the content file's stand-in.
 */
export function sharedHeader(input: SharedHeaderInput): { title: string; byline: string } {
  const name = input.sharerName.trim() || copy.shared.someone;
  const byline = isYear(input.sharerPassoutYear) ? copy.shared.sharedBy(name, input.sharerPassoutYear) : copy.shared.sharedByName(name);
  const title = input.kind === "batch" && isYear(input.batchYear) ? copy.shared.batchTitle(input.batchYear) : copy.shared.title;
  return { title, byline };
}

/** What the page says instead when there is no live link: wait after too many guesses, it has ended, or open the link. */
export function sharedClosedCopy(input: { hasCookie: boolean; notice: string | null; hours: number; limited: string }): string {
  if (input.notice === "limited") return input.limited;
  if (input.notice === "ended" || input.hasCookie) return copy.shared.ended(input.hours);
  return copy.shared.useLink;
}
