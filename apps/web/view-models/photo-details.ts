import { labelFor, OCCASIONS, PHOTO_HOUSES, type Occasion, type PhotoCard, type PhotoHouse } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { photoDate } from "@/lib/photo-dates";

// A photograph's details, as label and value rows, for the viewer's details sheet and the photograph's own page.
// Who is tagged is not one of the rows: that is said beside the tag box, which a family link does not have (photo-manage.tsx).

export type PhotoDetailsInput = {
  captureOn: string | null;
  captureYear: number | null;
  batchYear: number | null;
  house: PhotoHouse | null;
  occasion: Occasion | null;
  note: string | null;
  uploaderName: string | null;
  // Only exactly true means held. An unknown status is never shown as held.
  held: boolean | null | undefined;
};

export type PhotoDetailKey = "held" | "taken" | "batch" | "house" | "occasion" | "uploadedBy";
export type PhotoDetailRow = { key: PhotoDetailKey; label: string; value: string };

const labels = copy.photo.detailLabels;

function byName(a: string, b: string) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function occasionValue(occasion: Occasion | null, note: string | null): string {
  const name = labelFor(OCCASIONS, occasion);
  const words = note?.trim() ?? "";
  if (name && words) return copy.photo.occasionWithNote(name, words);
  return name || words;
}

/** Who is tagged, in the order they are shown: names, and the number itself where no member has it yet. */
export function taggedList(tagged: readonly string[]): string[] {
  return tagged.map((name) => name.trim()).filter((name) => name.length > 0).sort(byName);
}

export function photoDetailRows(input: PhotoDetailsInput): PhotoDetailRow[] {
  const uploader = input.uploaderName?.trim() || copy.photo.anonymous;
  const rows: PhotoDetailRow[] = [
    { key: "held", label: labels.review, value: input.held === true ? copy.archive.waitingForReview : "" },
    { key: "taken", label: labels.taken, value: photoDate({ captureOn: input.captureOn, captureYear: input.captureYear }) },
    { key: "batch", label: labels.batch, value: input.batchYear == null ? "" : String(input.batchYear) },
    { key: "house", label: labels.house, value: labelFor(PHOTO_HOUSES, input.house) },
    { key: "occasion", label: labels.occasion, value: occasionValue(input.occasion, input.note) },
    { key: "uploadedBy", label: labels.uploadedBy, value: uploader },
  ];
  return rows.filter((row) => row.value.length > 0);
}

/** A card from a photograph list (Feed, Batch, Me or the family link). */
export function cardDetails(photo: PhotoCard): PhotoDetailsInput {
  return {
    captureOn: photo.capture_on,
    captureYear: photo.capture_year,
    batchYear: photo.batch_year,
    house: photo.house,
    occasion: photo.occasion,
    note: photo.occasion_note,
    uploaderName: photo.uploader_username,
    held: photo.held === true,
  };
}

export function cardDetailRows(photo: PhotoCard): PhotoDetailRow[] {
  return photoDetailRows(cardDetails(photo));
}

// The rows that name a member. A batch family link (Phase 11) shows none: a visitor sees no other member's details.
const memberRows: readonly PhotoDetailKey[] = ["uploadedBy"];

/** A batch family link's details: the photograph's own facts only (when, batch, house, occasion). */
export function familyDetailRows(photo: PhotoCard): PhotoDetailRow[] {
  return cardDetailRows(photo).filter((row) => !memberRows.includes(row.key));
}

/**
 * The photograph's own page. It says a photograph is held in its own fuller note (who can see it meanwhile), so the
 * short held row is left out here rather than said twice.
 */
export function photoPageRows(photo: PhotoCard): PhotoDetailRow[] {
  return cardDetailRows(photo).filter((row) => row.key !== "held");
}
