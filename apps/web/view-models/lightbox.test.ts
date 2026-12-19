import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  closeInHistory,
  lightboxAfterKey,
  lightboxHistoryState,
  lightboxPreloadIndexes,
  moveInHistory,
  openInHistory,
  openedPhotoId,
  type HistoryLike,
  leaveViewerAndSheet,
} from "./lightbox.ts";

describe("lightbox keys", () => {
  it("moves to the next and previous photograph and stops at the ends", () => {
    assert.equal(lightboxAfterKey("ArrowRight", 0, 3), 1);
    assert.equal(lightboxAfterKey("ArrowRight", 2, 3), 2);
    assert.equal(lightboxAfterKey("ArrowLeft", 2, 3), 1);
    assert.equal(lightboxAfterKey("ArrowLeft", 0, 3), 0);
  });

  it("closes on escape and ignores other keys", () => {
    assert.equal(lightboxAfterKey("Escape", 1, 3), null);
    assert.equal(lightboxAfterKey("Enter", 1, 3), 1);
  });
});

describe("lightbox preloads", () => {
  it("names the next photograph first and then the previous one", () => {
    assert.deepEqual(lightboxPreloadIndexes(2, 5), [3, 1]);
  });

  it("leaves out a neighbour that does not exist", () => {
    assert.deepEqual(lightboxPreloadIndexes(0, 5), [1]);
    assert.deepEqual(lightboxPreloadIndexes(4, 5), [3]);
    assert.deepEqual(lightboxPreloadIndexes(0, 1), []);
  });

  it("names nothing for a position outside the list", () => {
    assert.deepEqual(lightboxPreloadIndexes(-1, 5), []);
    assert.deepEqual(lightboxPreloadIndexes(5, 5), []);
    assert.deepEqual(lightboxPreloadIndexes(0, 0), []);
  });
});

const idA = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const idB = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

// A history that records each call. The real one is covered by use-lightbox.test.tsx against jsdom.
class FakeHistory implements HistoryLike {
  calls: string[] = [];
  state: unknown;
  constructor(state: unknown = null) {
    this.state = state;
  }
  pushState(state: unknown) {
    this.calls.push("push");
    this.state = state;
  }
  replaceState(state: unknown) {
    this.calls.push("replace");
    this.state = state;
  }
  back() {
    this.calls.push("back");
  }
}

const fakeHistory = (initial: unknown = null) => new FakeHistory(initial);

describe("lightbox history state", () => {
  it("holds only the photograph's id", () => {
    assert.deepEqual(lightboxHistoryState(idA), { lightbox: idA });
    assert.deepEqual(Object.keys(lightboxHistoryState(idA)), ["lightbox"]);
  });

  it("reads the id back, and nothing else, from a state that holds one", () => {
    assert.equal(openedPhotoId(lightboxHistoryState(idA)), idA);
    assert.equal(openedPhotoId({ lightbox: idA, __vinext_historyIndex: 4, other: "x" }), idA);
  });

  it("reads no id from anything that is not a plain id, so a stray state cannot open or point anywhere", () => {
    for (const state of [null, undefined, "x", 4, [], {}, { lightbox: 5 }, { lightbox: "" }, { lightbox: "../../etc" }, { lightbox: "a b" }, { lightbox: "x".repeat(65) }, { lightbox: { id: idA } }]) {
      assert.equal(openedPhotoId(state), null, JSON.stringify(state));
    }
  });
});

describe("lightbox history", () => {
  it("adds one history entry when a photograph is opened", () => {
    const history = fakeHistory({ page: 1 });
    openInHistory(history, idA);
    assert.deepEqual(history.calls, ["push"]);
    assert.equal(openedPhotoId(history.state), idA);
  });

  it("adds no second entry for moving between photographs, only rewrites the current one", () => {
    const history = fakeHistory();
    openInHistory(history, idA);
    moveInHistory(history, idB);
    moveInHistory(history, idA);
    assert.deepEqual(history.calls, ["push", "replace", "replace"]);
    assert.equal(openedPhotoId(history.state), idA);
  });

  it("does not stack a second entry when opened again while its entry is already current", () => {
    const history = fakeHistory(lightboxHistoryState(idA));
    openInHistory(history, idB);
    assert.deepEqual(history.calls, ["replace"]);
    assert.equal(openedPhotoId(history.state), idB);
  });

  it("does not rewrite the entry when it already names the photograph", () => {
    const history = fakeHistory(lightboxHistoryState(idA));
    moveInHistory(history, idA);
    assert.deepEqual(history.calls, []);
  });

  it("goes back one entry to close, so the back button and the close button do the same thing", () => {
    const history = fakeHistory();
    openInHistory(history, idA);
    assert.equal(closeInHistory(history), true);
    assert.deepEqual(history.calls, ["push", "back"]);
  });

  it("leaves the history alone when there is no entry of its own to go back from", () => {
    const history = fakeHistory({ page: 1 });
    assert.equal(closeInHistory(history), false);
    assert.deepEqual(history.calls, []);
  });
});

describe("leaving the viewer from its details sheet", () => {
  it("goes back two steps at once, out of the sheet's entry and the viewer's", () => {
    const moves: number[] = [];
    leaveViewerAndSheet({ go: (delta) => moves.push(delta) });
    assert.deepEqual(moves, [-2]);
  });
});
