import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import { copy } from "@/content/copy";

const twoDigits = (value: number) => String(value).padStart(2, "0");

/**
 * When a family link ends, in the member's own time: "Ends 23 Dec 2026, 14:05". Month names come from the content file,
 * so every browser says the same. A time that cannot be read says only that it ends within the link's lifetime.
 */
export function linkEndsInWords(iso: string): string {
  const end = new Date(iso);
  if (!iso || Number.isNaN(end.getTime())) return copy.shared.endsUnknown(SHARE_LINK_HOURS);
  const day = `${end.getDate()} ${copy.dates.months[end.getMonth()]} ${end.getFullYear()}`;
  return copy.shared.ends(`${day}, ${twoDigits(end.getHours())}:${twoDigits(end.getMinutes())}`);
}
