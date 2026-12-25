// How photographs are kept is told in full until the first upload from this device, and in one line after that. Only the fact that it
// was told is kept, on the device, with nothing about the member. An app's screens have the same storage, as with lib/theme.ts.

const KEY = "ajinkyans-privacy-note";

export function privacyNoteSeen(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem(KEY) != null;
  } catch {
    return false;
  }
}

export function sawPrivacyNote(storage: Pick<Storage, "setItem"> | null): void {
  try {
    storage?.setItem(KEY, "1");
  } catch {
    // It is told in full again next time.
  }
}
