/** The top of the page, where the newest photographs are. The web version is here; an app's own screens scroll themselves. */

/** Whether the member is at the top, or so near it that a new photograph above would not take away what they are looking at. */
export const isNearTop = (): boolean => window.scrollY < window.innerHeight / 2;

export const goToTop = (): void => window.scrollTo({ top: 0, behavior: "instant" });
