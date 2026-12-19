// The Light / Dark / System choice. It is saved on the device (never sent anywhere) and shown by one attribute on the
// <html> element: data-theme="light" or "dark" pins that side, and no attribute means "follow the phone". The colours
// themselves live in app/globals.css as light-dark() roles; nothing here knows a colour.

export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

export const DEFAULT_THEME_CHOICE: ThemeChoice = "system";
export const THEME_STORAGE_KEY = "ajinkyans-theme";
export const THEME_ATTRIBUTE = "data-theme";

type Reader = Pick<Storage, "getItem"> | null | undefined;
type Writer = Pick<Storage, "setItem" | "removeItem"> | null | undefined;
// The two things applyTheme needs from <html>, so a test can hand it a stand-in.
type Root = { setAttribute: (name: string, value: string) => void; removeAttribute: (name: string) => void };

// Anything that is not one of the three known words is System. Whatever is in storage is never trusted further.
export function parseThemeChoice(value: unknown): ThemeChoice {
  return THEME_CHOICES.find((choice) => choice === value) ?? DEFAULT_THEME_CHOICE;
}

export function readStoredTheme(storage: Reader): ThemeChoice {
  try {
    return parseThemeChoice(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_CHOICE;
  }
}

// System is saved as "nothing saved", so the phone's own setting rules again. Saving is best effort: a private window
// may block storage, and the page still switches for as long as it is open. Returns whether the choice was saved.
export function saveThemeChoice(storage: Writer, choice: ThemeChoice): boolean {
  if (!storage) return false;
  try {
    if (choice === "system") storage.removeItem(THEME_STORAGE_KEY);
    else storage.setItem(THEME_STORAGE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

export function applyTheme(root: Root, choice: ThemeChoice): void {
  if (choice === "system") root.removeAttribute(THEME_ATTRIBUTE);
  else root.setAttribute(THEME_ATTRIBUTE, choice);
}

// The browser's localStorage, or null where there is none or reading it throws (some privacy settings do).
export function deviceStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
