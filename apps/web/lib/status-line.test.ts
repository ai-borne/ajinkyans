import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { statusLine } from "./status-line.ts";
import { NOTHING_SENDING, uploadStatus } from "./upload-status.ts";

describe("the line under the header", () => {
  it("says nothing while there is a line and nothing waits", () => {
    assert.equal(statusLine({ offline: false, ...NOTHING_SENDING }), null);
    assert.equal(statusLine({ offline: false, unsent: 3, waiting: false }), null, "photographs on their way are no news");
  });

  it("says that the phone is offline, and that what is left goes by itself", () => {
    assert.equal(statusLine({ offline: true, ...NOTHING_SENDING }), copy.status.offline);
    assert.equal(statusLine({ offline: true, unsent: 2, waiting: true }), copy.status.offlineUnsent(2));
  });

  it("says that photographs wait to be tried again", () => {
    assert.equal(statusLine({ offline: false, unsent: 1, waiting: true }), copy.status.waiting(1));
  });

  it("uses the singular and the plural correctly", () => {
    assert.match(copy.status.offlineUnsent(1), /1 photograph is waiting\. It /);
    assert.match(copy.status.offlineUnsent(3), /3 photographs are waiting\. They /);
    assert.match(copy.status.waiting(1), /^1 photograph is waiting\. It /);
    assert.match(copy.status.waiting(3), /^3 photographs are waiting\. They /);
  });
});

describe("what the upload tells the rest of the app", () => {
  it("is heard by whoever watches, once for each change, until they leave", () => {
    const heard: number[] = [];
    const leave = uploadStatus.watch(() => heard.push(uploadStatus.now().unsent));
    uploadStatus.tell({ unsent: 2, waiting: true });
    const now = uploadStatus.now();
    uploadStatus.tell({ unsent: 2, waiting: true });
    assert.equal(uploadStatus.now(), now, "the same news is the same object, or a screen would draw for ever");
    uploadStatus.tell(NOTHING_SENDING);
    leave();
    uploadStatus.tell({ unsent: 5, waiting: false });
    assert.deepEqual(heard, [2, 0]);
    uploadStatus.tell(NOTHING_SENDING);
  });
});
