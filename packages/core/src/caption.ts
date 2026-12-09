import { labelFor, OCCASIONS, PHOTO_HOUSES } from "./constants";
import type { Occasion, PhotoHouse } from "./database";

function byUsername(a: string, b: string) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export type CaptionTag = {
  schoolNumber: string;
  username: string | null;
};

export function buildPhotographCaption(input: {
  captureOn: string | null;
  batchLabel?: string | null;
  occasion: Occasion | null;
  house: PhotoHouse | null;
  note: string | null;
  tags: readonly CaptionTag[];
  undatedLabel: string;
}): string {
  const names = input.tags.flatMap((tag) => (tag.username ? [tag.username] : [])).sort(byUsername);
  const parts = [
    input.captureOn ?? input.undatedLabel,
    input.batchLabel?.trim() ?? "",
    labelFor(OCCASIONS, input.occasion),
    labelFor(PHOTO_HOUSES, input.house),
    input.note?.trim() ?? "",
    names.join(", "),
  ];
  return parts.filter((part) => part.length > 0).join(" · ");
}
