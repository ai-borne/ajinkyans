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

export type CaptionInput = {
  captureOn: string | null;
  batchLabel?: string | null;
  occasion: Occasion | null;
  house: PhotoHouse | null;
  note: string | null;
  tags: readonly CaptionTag[];
  undatedLabel: string;
};

export function photographCaptionLines(input: CaptionInput): string[] {
  const names = input.tags.flatMap((tag) => (tag.username ? [tag.username] : [])).sort(byUsername);
  const details = [input.batchLabel?.trim() ?? "", labelFor(OCCASIONS, input.occasion), labelFor(PHOTO_HOUSES, input.house)].filter(
    (part) => part.length > 0,
  );
  const note = input.note?.trim() ?? "";
  const lines = [input.captureOn ?? input.undatedLabel];
  if (details.length > 0) lines.push(details.join(" · "));
  if (note.length > 0) lines.push(note);
  if (names.length > 0) lines.push(names.join(", "));
  return lines;
}

export function buildPhotographCaption(input: CaptionInput): string {
  return photographCaptionLines(input).join(" · ");
}
