// Half a screen: enough to show the next page, which has usually been read already, before the member reaches the end.
const MARGIN = "0px 0px 50% 0px";

/**
 * Tells, once, that the end of a list is nearly in sight, and gives back a way to stop watching. The web version is here; an
 * app's own list says the same of itself. A browser that cannot watch says nothing, and the member presses the button instead.
 */
export function watchNearEnd(end: Element, onNear: () => void, Observer: typeof IntersectionObserver | undefined = globalThis.IntersectionObserver): () => void {
  if (!Observer) return () => undefined;
  const observer = new Observer(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      onNear();
    },
    { rootMargin: MARGIN },
  );
  observer.observe(end);
  return () => observer.disconnect();
}
