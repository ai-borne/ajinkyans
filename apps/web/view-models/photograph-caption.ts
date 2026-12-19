import { copy } from "@/content/copy";
import { captureDate } from "@/lib/photo-dates";

// How a photograph is named to screen readers, on its tile and in the viewer: by the date in words.
export function photoAlt(photo: { capture_on: string | null; capture_year: number | null }) {
  const when = captureDate({ captureOn: photo.capture_on, captureYear: photo.capture_year });
  return when == null ? copy.archive.altUndated : copy.archive.alt(when);
}
