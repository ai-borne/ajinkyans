import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toast } from "sonner";
import { holdPage } from "./page-hold.ts";
import { letUploadMessagesGo, uploadMessage } from "./upload-message.ts";

const BOTTOM = "bottom-center";
// The library waits for the next frame to take a message away. There are none here.
globalThis.requestAnimationFrame ??= () => 0;

/** Something open over the page while this runs, such as the photo viewer. */
function withPageHeld(run: () => void) {
  Object.assign(globalThis, { document: { body: { style: { overflow: "" } } } });
  const letGo = holdPage();
  try {
    run();
  } finally {
    letGo();
    Reflect.deleteProperty(globalThis, "document");
  }
}

describe("where a message about how an upload went comes", () => {
  it("is the bottom, off the new photographs at the top of the page", () => {
    assert.equal(uploadMessage(false).position, BOTTOM);
  });

  it("is with all other messages while the upload sheet is open, whose Post and Retry are at the bottom", () => {
    assert.equal("position" in uploadMessage(true), false);
  });

  it("is with all other messages while anything else is open over the page, whose buttons are at the bottom too", () => {
    withPageHeld(() => assert.equal("position" in uploadMessage(false), false));
    assert.equal(uploadMessage(false).position, BOTTOM);
  });

  it("changes nothing in how it looks", () => {
    const [{ position: _, ...below }, above] = [uploadMessage(false), uploadMessage(true)];
    assert.deepEqual(below, above);
    assert.deepEqual(above, { unstyled: true, className: "upload-message" });
  });
});

describe("letting the messages at the bottom go", () => {
  it("takes every one of them, and leaves those at the top alone", () => {
    const [added, notAdded] = [toast.success("added", uploadMessage(false)), toast.error("not added", uploadMessage(false))];
    const others = [toast.success("saved"), toast.error("over the sheet", uploadMessage(true))];
    letUploadMessagesGo();
    const left = toast.getToasts().map(({ id }) => id);
    for (const gone of [added, notAdded]) assert.equal(left.includes(gone), false);
    for (const other of others) assert.equal(left.includes(other), true);
  });
});
