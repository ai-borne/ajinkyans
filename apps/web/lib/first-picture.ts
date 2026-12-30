import { afterPaint } from "./after-paint";

// What a photograph's address begins with (photoImagePath in packages/core), and so no icon or drawing of the app's own.
const PHOTOGRAPH = 'img[src*="/api/v1/photos/"]';
/** How long a page that shows no photograph is waited for. */
export const FIRST_PICTURE_WAITS_MS = 5000;

/**
 * Runs something once the first photograph is on the screen, so that it never makes the opening slower, and gives back a way to call it
 * off. The web version is here; an app version would wait for its own first photograph behind the same shape.
 */
export function afterFirstPicture(run: () => void): () => void {
  let stop = () => {};
  const go = () => {
    stop();
    stop = afterPaint(run);
  };
  const loaded = ({ target }: Event) => {
    if (target instanceof HTMLImageElement && target.matches(PHOTOGRAPH)) go();
  };
  // The news of one picture does not climb up the page, so it is listened for on its way down.
  document.addEventListener("load", loaded, true);
  const timer = window.setTimeout(go, FIRST_PICTURE_WAITS_MS);
  stop = () => {
    document.removeEventListener("load", loaded, true);
    window.clearTimeout(timer);
  };
  if ([...document.querySelectorAll<HTMLImageElement>(PHOTOGRAPH)].some(({ complete, naturalWidth }) => complete && naturalWidth > 0)) go();
  return () => stop();
}
