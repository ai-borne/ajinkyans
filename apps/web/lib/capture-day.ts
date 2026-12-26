import { loadDateReader, readCaptureDate, type DateReader } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { untilArrived, type PartWorld } from "./fetched-part";
import { UploadFailure } from "./upload-failure";

type World = PartWorld & { load?: () => Promise<DateReader> };

/** Fetches the reader ahead, so that a photograph chosen now can be made ready when the line has gone. */
export const fetchDateReader = (): void => void loadDateReader().catch(() => undefined);

// The day a photograph was taken, read from the chosen file on the member's own device. The resized copies carry no EXIF,
// so the day travels beside them, and the place and camera details in the same block never leave the device. A photograph
// that has no date is sent without one. If the reader does not arrive nobody knows whether it has, so the member is told instead.
export async function captureDayOf(file: Blob, { load = loadDateReader, ...world }: World): Promise<string | null> {
  let found: DateReader;
  try {
    found = await untilArrived(load, world);
  } catch (error) {
    throw error instanceof UploadFailure ? error : new UploadFailure("tryAgain", copy.upload.dateNotRead);
  }
  return (await readCaptureDate(file, undefined, async () => found)).capture_on;
}
