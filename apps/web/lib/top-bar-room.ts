/**
 * Tells the page's styles how tall the top bar is just now, with the band under it, so that a message can come under both
 * (--message-room in app/globals.css). The web version is here. An app shows the same screens, so it needs no other.
 */
export const TOP_BAR_HEIGHT = "--top-bar-height";

export function keepTopBarHeight(bar: HTMLElement): () => void {
  const { style } = document.documentElement;
  const measure = () => style.setProperty(TOP_BAR_HEIGHT, `${bar.offsetHeight}px`);
  measure();
  const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  watcher?.observe(bar);
  return () => {
    watcher?.disconnect();
    style.removeProperty(TOP_BAR_HEIGHT);
  };
}
