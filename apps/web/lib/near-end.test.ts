import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { watchNearEnd } from "./near-end.ts";

type Told = (entries: { isIntersecting: boolean }[]) => void;

// A made-up browser observer: a test says what it saw.
function observerOf() {
  const kept = { tell: (() => undefined) as Told, options: {} as { rootMargin?: string }, watched: [] as unknown[], stopped: 0 };
  class Observer {
    constructor(tell: Told, options: { rootMargin?: string }) {
      kept.tell = tell;
      kept.options = options;
    }
    observe(element: unknown) {
      kept.watched.push(element);
    }
    disconnect() {
      kept.stopped += 1;
    }
  }
  return { kept, Observer: Observer as unknown as typeof IntersectionObserver };
}
const end = {} as Element;

describe("nearing the end of a list", () => {
  it("is told before the end is in sight, half a screen away", () => {
    const { kept, Observer } = observerOf();
    watchNearEnd(end, () => undefined, Observer);
    assert.deepEqual(kept.watched, [end]);
    assert.equal(kept.options.rootMargin, "0px 0px 50% 0px");
  });

  it("says so once, and only when the end is near", () => {
    const { kept, Observer } = observerOf();
    let told = 0;
    watchNearEnd(end, () => (told += 1), Observer);
    kept.tell([{ isIntersecting: false }]);
    assert.equal(told, 0);
    kept.tell([{ isIntersecting: true }]);
    assert.equal(told, 1);
    assert.equal(kept.stopped, 1);
  });

  it("stops when it is no longer wanted", () => {
    const { kept, Observer } = observerOf();
    watchNearEnd(end, () => undefined, Observer)();
    assert.equal(kept.stopped, 1);
  });

  it("does nothing in a browser that cannot watch, where the button is still there to press", () => {
    assert.doesNotThrow(() => watchNearEnd(end, () => assert.fail("nothing to tell"), undefined)());
  });
});
