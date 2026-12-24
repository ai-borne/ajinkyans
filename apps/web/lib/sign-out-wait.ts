/** The longest a member waits for the device before they are signed out all the same. */
export const SIGN_OUT_WAITS_MS = 2000;

// Every version of the store of photographs (lib/device-photos.ts) clears itself through this at sign-out. If the device does not
// answer in time the member goes on regardless: a sign-out must never be held up, and the home page they land on clears again.
export async function withinSignOutWait(clearing: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<void>((resolve) => (timer = setTimeout(resolve, SIGN_OUT_WAITS_MS)));
  await Promise.race([clearing, waited]);
  clearTimeout(timer);
}
