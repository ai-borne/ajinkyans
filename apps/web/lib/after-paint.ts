/**
 * Runs something once the page has been drawn, so it never delays what the visitor sees. The web version is here; an app
 * version would wait for its own first screen behind the same `afterPaint(run)` shape.
 */
export type PaintWindow = {
  requestAnimationFrame: (run: () => void) => number;
  cancelAnimationFrame: (id: number) => void;
  setTimeout: (run: () => void) => number;
  clearTimeout: (id: number) => void;
};

// Each called on the window itself, as the browser requires.
const browserWindow = (): PaintWindow => ({
  requestAnimationFrame: (run) => window.requestAnimationFrame(run),
  cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
  setTimeout: (run) => window.setTimeout(run),
  clearTimeout: (id) => window.clearTimeout(id),
});

/** Runs `run` after the next frame is drawn, and gives back a way to call it off. */
export function afterPaint(run: () => void, win: PaintWindow = browserWindow()): () => void {
  let task: number | undefined;
  // A frame's own callback runs just before the drawing; a task queued from it runs just after.
  const frame = win.requestAnimationFrame(() => {
    task = win.setTimeout(run);
  });
  return () => {
    win.cancelAnimationFrame(frame);
    if (task !== undefined) win.clearTimeout(task);
  };
}
