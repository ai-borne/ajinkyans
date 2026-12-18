import { photographCaptionLines, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";

export function photoAlt(photo: PhotoCard) {
  const when = photo.capture_on ?? (photo.capture_year == null ? copy.photo.missingYear : String(photo.capture_year));
  return copy.archive.alt(when);
}

export function photoCaptionLines(photo: PhotoCard, options?: { includeBatch?: boolean }) {
  const lines = photographCaptionLines({
    captureOn: photo.capture_on,
    batchLabel: options?.includeBatch && photo.batch_year != null ? copy.archive.batchNamed(photo.batch_year) : null,
    occasion: photo.occasion,
    house: photo.house,
    note: photo.occasion_note,
    tags: (photo.tagged_usernames ?? []).map((username) => ({ schoolNumber: username, username })),
    undatedLabel: copy.undated,
  });
  // A held photograph says so first, in the viewer and on a captioned tile.
  return photo.held === true ? [copy.archive.waitingForReview, ...lines] : lines;
}

export function photoCaption(photo: PhotoCard, options?: { includeBatch?: boolean }) {
  return photoCaptionLines(photo, options).join(" · ");
}
