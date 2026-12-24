import { labelFor, OCCASIONS, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";

// The words under a photograph that is shown whole. The byline is one line of what is known; the caption is the uploader's own.
export type PhotoWords = { byline: string; caption: string | null };

function words(photo: PhotoCard, name: string): PhotoWords {
  const batch = photo.batch_year == null ? "" : copy.batch.title(photo.batch_year);
  return {
    byline: copy.photo.byline([name, batch, labelFor(OCCASIONS, photo.occasion)].filter((part) => part.length > 0)),
    caption: photo.occasion_note?.trim() || null,
  };
}

export function memberPhotoWords(photo: PhotoCard): PhotoWords {
  return words(photo, photo.uploader_username?.trim() || copy.photo.anonymous);
}

/** A family visitor's: the photograph's own facts only, and never a member's name. */
export function familyPhotoWords(photo: PhotoCard): PhotoWords {
  return words(photo, "");
}
