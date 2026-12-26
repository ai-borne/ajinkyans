import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NO_ZOOM, movedByKey, type Zoom } from "./viewer-gestures.ts";

const room = { box: { width: 400, height: 800 }, photo: { width: 400, height: 800 } };
const twice: Zoom = { scale: 2, offset: { x: 0, y: 0 } };

describe("a zoomed photograph moved by the arrow keys", () => {
  // Someone who cannot drag must be able to reach every part of the photograph.
  it("shows more of what lies that way, a quarter of the screen for each press", () => {
    assert.deepEqual(movedByKey(twice, "ArrowRight", room), { scale: 2, offset: { x: -100, y: 0 } });
    assert.deepEqual(movedByKey(twice, "ArrowLeft", room), { scale: 2, offset: { x: 100, y: 0 } });
    assert.deepEqual(movedByKey(twice, "ArrowDown", room), { scale: 2, offset: { x: 0, y: -200 } });
    assert.deepEqual(movedByKey(twice, "ArrowUp", room), { scale: 2, offset: { x: 0, y: 200 } });
  });

  it("reaches the edge of the photograph and goes no further", () => {
    let zoom = twice;
    for (let press = 0; press < 10; press += 1) zoom = movedByKey(zoom, "ArrowRight", room)!;
    assert.deepEqual(zoom, { scale: 2, offset: { x: -200, y: 0 } });
  });

  it("leaves the arrows to the next photograph while it is not zoomed, and leaves every other key alone", () => {
    assert.equal(movedByKey(NO_ZOOM, "ArrowRight", room), null);
    assert.equal(movedByKey(twice, "Escape", room), null);
  });
});
