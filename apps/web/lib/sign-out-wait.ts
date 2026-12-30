/** The longest a member waits for the device before they are signed out all the same. */
export const SIGN_OUT_WAITS_MS = 2000;

/** What was asked, or `otherwise` when it does not come in time. */
export async function within<T>(milliseconds: number, asked: Promise<T>, otherwise: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<T>((resolve) => (timer = setTimeout(() => resolve(otherwise), milliseconds)));
  try {
    return await Promise.race([asked, waited]);
  } finally {
    clearTimeout(timer);
  }
}

// What is asked of the device at sign-out, such as clearing the photographs kept on it (lib/device-photos.ts, lib/upload-store.ts). If it
// does not answer in time the member goes on regardless, with `otherwise`: a sign-out must never be held up, and the home page they
// land on clears again.
export const withinSignOutWait = <T>(asked: Promise<T>, otherwise: T): Promise<T> => within(SIGN_OUT_WAITS_MS, asked, otherwise);
