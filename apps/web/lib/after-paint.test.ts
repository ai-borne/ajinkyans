import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type PaintWindow, afterPaint } from "./after-paint.ts";

// A browser that paints only when told to, so the test can say what had happened by then.
function paintingWindow() {
  const frames = new Map<number, () => void>();
  const tasks = new Map<number, () => void>();
  let next = 1;
  const add = (to: Map<number, () => void>) => (run: () => void) => {
    to.set(next, run);
    return next++;
  };
  const drain = (from: Map<number, () => void>) => {
    const runs = [...from.values()];
    from.clear();
    for (const run of runs) run();
  };
  const win: PaintWindow = {
    requestAnimationFrame: add(frames),
    cancelAnimationFrame: (id) => void frames.delete(id),
    setTimeout: add(tasks),
    clearTimeout: (id) => void tasks.delete(id),
  };
  return { win, frame: () => drain(frames), task: () => drain(tasks) };
}

describe("afterPaint", () => {
  it("waits for the frame to be drawn: not at once, and not in the frame's own callback, which runs before the drawing", () => {
    const { win, frame, task } = paintingWindow();
    let ran = 0;
    afterPaint(() => (ran += 1), win);
    task();
    assert.equal(ran, 0);
    frame();
    assert.equal(ran, 0);
    task();
    assert.equal(ran, 1);
  });

  it("does nothing once cancelled, before the frame or after it", () => {
    for (const drawn of [false, true]) {
      const { win, frame, task } = paintingWindow();
      let ran = 0;
      const cancel = afterPaint(() => (ran += 1), win);
      if (drawn) frame();
      cancel();
      frame();
      task();
      assert.equal(ran, 0);
    }
  });
});
