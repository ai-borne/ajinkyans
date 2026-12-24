import { devicePhotos } from "@/lib/device-photos";

/** The longest a member waits for the device before they are signed out all the same. */
export const WIPE_WAITS_MS = 2000;

// Wipes the photographs kept on the device before the page is left for good. If the device does not answer in time the member
// goes on regardless: a sign-out must never be held up, and the home page they land on wipes again.
export async function wipeBeforeLeaving(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<void>((resolve) => (timer = setTimeout(resolve, WIPE_WAITS_MS)));
  await Promise.race([devicePhotos().wipe(), waited]);
  clearTimeout(timer);
}
