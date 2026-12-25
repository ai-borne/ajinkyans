/** Where the member is in the page, and the way to the top, where the newest photographs are. The web version is here; an app's own screens scroll themselves. */

/** Whether the member is at the top, or so near it that a new photograph above would not take away what they are looking at. */
export const isNearTop = (): boolean => window.scrollY < window.innerHeight / 2;

export const goToTop = (): void => window.scrollTo({ top: 0, behavior: "instant" });

/** How far down the page is, and how far down it can go. */
export const pagePlace = () => ({ top: window.scrollY, room: document.documentElement.scrollHeight - window.innerHeight });

/** Calls back each time the page has moved, until it is told to stop. */
export function whenScrolled(moved: () => void): () => void {
  window.addEventListener("scroll", moved, { passive: true });
  return () => window.removeEventListener("scroll", moved);
}
