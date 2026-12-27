/**
 * Tells the page's styles how tall a bar is just now, so that a message can stand clear of it (--message-room in app/screen-edges.css and
 * --message-rise in app/upload-message.css). The web version is here. An app shows the same screens, so it needs no other.
 */
function keepHeight(name: string, bar: HTMLElement): () => void {
  const { style } = document.documentElement;
  const measure = () => style.setProperty(name, `${bar.offsetHeight}px`);
  measure();
  const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  watcher?.observe(bar);
  return () => {
    watcher?.disconnect();
    style.removeProperty(name);
  };
}

/** The top bar, with the band under it. */
export const TOP_BAR_HEIGHT = "--top-bar-height";
export const keepTopBarHeight = (bar: HTMLElement) => keepHeight(TOP_BAR_HEIGHT, bar);

/** The bar with Save, which is there only while a form has something to save, and grows with what went wrong. Given to it as its `ref`. */
export const SAVE_BAR_HEIGHT = "--save-bar-height";
export const keepSaveBarHeight = (bar: HTMLElement | null) => (bar ? keepHeight(SAVE_BAR_HEIGHT, bar) : undefined);
