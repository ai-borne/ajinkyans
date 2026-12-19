import { THEME_ATTRIBUTE, THEME_CHOICES, THEME_STORAGE_KEY } from "./theme.ts";

// Runs inside <head>, before the page paints, so a saved Light or Dark choice is on <html> from the first frame and
// the other theme never flashes. It is a fixed piece of text built from this app's own constants: it holds no stored
// value and takes nothing from a request, so there is nothing for anyone to inject. It does what
// applyTheme(root, readStoredTheme(localStorage)) does (lib/theme.test.ts runs both and compares); it is written out
// longhand because it cannot import anything. Without a saved choice it leaves the page alone, and the stylesheet follows the phone.
const pinned = THEME_CHOICES.filter((choice) => choice !== "system");

export const themeInitScript =
  `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});` +
  `if(${JSON.stringify(pinned)}.indexOf(t)>-1)document.documentElement.setAttribute(${JSON.stringify(THEME_ATTRIBUTE)},t)}catch(e){}`;
