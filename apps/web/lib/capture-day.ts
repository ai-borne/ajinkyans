import { loadDateReader, readCaptureDate, type DateReader } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { deviceTimers, type Timers } from "./timers";
import { UploadFailure } from "./upload-failure";

/** How long to wait before the date reader, a part of the app fetched when it is first needed, is asked for again. */
export const READER_RETRY_MS = [1_000, 4_000] as const;

type World = {
  /** Goes on at once if there is a line, and when it is back if there is not. */
  ready: () => Promise<void>;
  load?: () => Promise<DateReader>;
  timers?: Timers;
};

/** Fetches the reader ahead, so that a photograph chosen now can be made ready when the line has gone. */
export const fetchDateReader = (): void => void loadDateReader().catch(() => undefined);

async function reader({ ready, load = loadDateReader, timers = deviceTimers() }: World): Promise<DateReader> {
  for (const ms of READER_RETRY_MS) {
    try {
      return await load();
    } catch {
      await ready();
      await new Promise<void>((resolve) => timers.after(ms, resolve));
    }
  }
  return load();
}

// The day a photograph was taken, read from the chosen file on the member's own device. The resized copies carry no EXIF,
// so the day travels beside them, and the place and camera details in the same block never leave the device. A photograph
// that has no date is sent without one. If the reader does not arrive nobody knows whether it has, so the member is told instead.
export async function captureDayOf(file: Blob, world: World): Promise<string | null> {
  let found: DateReader;
  try {
    found = await reader(world);
  } catch (error) {
    throw error instanceof UploadFailure ? error : new UploadFailure("tryAgain", copy.upload.dateNotRead);
  }
  return (await readCaptureDate(file, undefined, async () => found)).capture_on;
}
