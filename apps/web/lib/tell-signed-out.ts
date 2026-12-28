import { deviceStorage } from "./theme";

// The half of lib/session-tabs.ts that the home page needs, apart from it so that page stays light.
export const SIGNED_OUT_KEY = "ajinkyans-signed-out";

/** Tells the app's other open tabs that the member is signed out, by noting when: the browser tells them that the note changed. */
export function tellSignedOut(storage: Pick<Storage, "setItem"> | null = deviceStorage()): void {
  try {
    storage?.setItem(SIGNED_OUT_KEY, Date());
  } catch {
    // Storage refused. The other tabs find out at their next answer from the server.
  }
}
