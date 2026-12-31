import { SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";
import { within } from "@ajinkyans/core/within";

// What is asked of the device at sign-out, such as clearing the photographs kept on it (lib/device-photos.ts, lib/upload-store.ts). If it
// does not answer in time the member goes on regardless, with `otherwise`: a sign-out must never be held up, and the home page they
// land on clears again.
export const withinSignOutWait = <T>(asked: Promise<T>, otherwise: T): Promise<T> => within(SIGN_OUT_WAITS.device, asked, otherwise);
