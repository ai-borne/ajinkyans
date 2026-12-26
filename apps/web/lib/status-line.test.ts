import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { bandLine, needsMember, statusLine } from "./status-line.ts";
import { NOTHING_SENDING, type UploadStatus, uploadStatus } from "./upload-status.ts";

describe("what the upload sheet says of the line", () => {
  it("says nothing while there is a line and nothing waits", () => {
    assert.equal(statusLine({ offline: false, ...NOTHING_SENDING }), null);
    assert.equal(statusLine({ offline: false, unsent: 3, waiting: false, check: false }), null, "the sheet shows the photographs themselves");
  });

  it("says that the phone is offline, and that what is left goes by itself", () => {
    assert.equal(statusLine({ offline: true, ...NOTHING_SENDING }), copy.status.offline);
    assert.equal(statusLine({ offline: true, unsent: 2, waiting: true, check: true }), copy.status.offlineUnsent(2));
  });

  it("says that photographs wait to be tried again", () => {
    assert.equal(statusLine({ offline: false, unsent: 1, waiting: true, check: false }), copy.status.waiting(1));
  });

  it("says that a check is needed before anything else that waits, for nothing goes until then", () => {
    assert.equal(statusLine({ offline: false, unsent: 2, waiting: true, check: true }), copy.status.check);
  });

  it("uses the singular and the plural correctly", () => {
    assert.match(copy.status.offlineUnsent(1), /1 photograph is waiting\. It /);
    assert.match(copy.status.offlineUnsent(3), /3 photographs are waiting\. They /);
    assert.match(copy.status.waiting(1), /^1 photograph is waiting\. It /);
    assert.match(copy.status.waiting(3), /^3 photographs are waiting\. They /);
  });
});

const status = (over: Partial<UploadStatus> = {}): UploadStatus => ({ ...NOTHING_SENDING, ...over });

describe("the band under the header, which is there on every tab", () => {
  it("says nothing while nothing is being added", () => {
    assert.equal(bandLine({ offline: false, ...status() }), null);
  });

  it("counts through the photographs being added", () => {
    assert.equal(bandLine({ offline: false, ...status({ unsent: 3, total: 3, kept: true }) }), "Adding 1 of 3");
    assert.equal(bandLine({ offline: false, ...status({ unsent: 2, total: 3, kept: true }) }), "Adding 2 of 3");
    assert.equal(bandLine({ offline: false, ...status({ unsent: 1, total: 1, kept: true }) }), copy.status.adding(1, 1));
  });

  it("asks the member to keep the app open for as long as closing it would lose one", () => {
    assert.equal(bandLine({ offline: false, ...status({ unsent: 2, total: 3 }) }), `${copy.status.adding(2, 3)}. ${copy.status.keepOpen}`);
  });

  it("says first what holds them up", () => {
    const sending = status({ unsent: 2, total: 3, waiting: true, kept: true });
    assert.equal(bandLine({ offline: true, ...sending }), copy.status.offlineUnsent(2));
    assert.equal(bandLine({ offline: false, ...sending }), copy.status.waiting(2));
  });

  it("asks for the member when a check is needed, and for nothing while an upload goes on by itself", () => {
    const held = status({ unsent: 2, total: 3, kept: true, check: true });
    assert.equal(bandLine({ offline: false, ...held }), copy.status.check);
    assert.equal(needsMember(held), true);
    assert.equal(needsMember({ ...held, check: false }), false);
  });

  it("says how many are not sent once it has given up, also while the phone is offline", () => {
    assert.equal(bandLine({ offline: false, ...status({ stopped: 2 }) }), "2 photographs are not sent yet.");
    assert.equal(bandLine({ offline: true, ...status({ stopped: 1 }) }), `${copy.status.offline} 1 photograph is not sent yet.`);
  });
});

// The sheet closes when the member posts, so this is where they learn of a photograph that can never be added as it is, and find out why.
describe("photographs that could not be added", () => {
  it("are said in the band, beside those that can still be tried again", () => {
    assert.equal(bandLine({ offline: false, ...status({ refused: 1 }) }), copy.upload.leftOut(1));
    assert.equal(bandLine({ offline: false, ...status({ stopped: 2, refused: 1 }) }), `${copy.status.notSent(2)} ${copy.upload.leftOut(1)}`);
    assert.deepEqual([copy.upload.leftOut(1), copy.upload.leftOut(3)], ["1 photograph could not be added.", "3 photographs could not be added."]);
  });

  it("wait until the others are through", () => {
    assert.equal(bandLine({ offline: false, ...status({ unsent: 2, total: 3, refused: 1, kept: true }) }), copy.status.adding(2, 3));
  });
});

describe("what the upload tells the rest of the app", () => {
  it("is heard by whoever watches, once for each change, until they leave", () => {
    const heard: number[] = [];
    const leave = uploadStatus.watch(() => heard.push(uploadStatus.now().unsent));
    uploadStatus.tell(status({ unsent: 2, waiting: true }));
    const now = uploadStatus.now();
    uploadStatus.tell(status({ unsent: 2, waiting: true }));
    assert.equal(uploadStatus.now(), now, "the same news is the same object, or a screen would draw for ever");
    for (const change of [{ total: 3 }, { stopped: 1 }, { kept: true }]) uploadStatus.tell(status({ unsent: 2, ...change }));
    uploadStatus.tell(NOTHING_SENDING);
    leave();
    uploadStatus.tell(status({ unsent: 5 }));
    assert.deepEqual(heard, [2, 2, 2, 2, 0], "each of the five is news");
    uploadStatus.tell(NOTHING_SENDING);
  });
});
