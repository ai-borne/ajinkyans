import { readCaptureDate } from "@ajinkyans/core";

// The day a photograph was taken, read from the chosen file on the member's own device. The resized copies carry no EXIF,
// so the day travels beside them, and the place and camera details in the same block never leave the device. A photograph
// with no readable date is sent without one.
export async function captureDayOf(file: Blob): Promise<string | null> {
  return (await readCaptureDate(file)).capture_on;
}
