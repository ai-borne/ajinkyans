import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import {
  hasFailedRow,
  isRefusedRow,
  keepFinishedRows,
  nothingLeftToSend,
  pendingItems,
  retryNotice,
  sendingNote,
  settleAttempt,
  submitLabel,
} from "./upload-retry.ts";
import type { ProgressRow } from "./upload-selection.ts";

const a = { id: "0:a.jpg" };
const b = { id: "1:b.jpg" };
const c = { id: "2:c.jpg" };

function row(id: string, status: ProgressRow["status"], error: string | null = null): ProgressRow {
  return { id, status, error };
}
const refused = (id: string): ProgressRow => ({ id, status: "error", error: "why", failure: "cannotWork" });

describe("which photographs still need sending", () => {
  it("is every photograph when nothing has been tried", () => {
    assert.deepEqual(pendingItems([a, b, c], []), [a, b, c]);
  });

  it("leaves out the photographs that were added and keeps the failed, stuck, and new ones", () => {
    const rows = [row(a.id, "done"), row(b.id, "error", "Upload failed")];
    assert.deepEqual(pendingItems([a, b, c], rows), [b, c]);
    assert.deepEqual(pendingItems([a, b], [row(a.id, "done"), row(b.id, "uploading")]), [b]);
  });

  it("is empty when every photograph was added, and keeps the list order", () => {
    assert.deepEqual(pendingItems([a, b], [row(a.id, "done"), row(b.id, "done")]), []);
    assert.deepEqual(pendingItems([c, a, b], [row(a.id, "done")]), [c, b]);
  });

  it("ignores rows for photographs that are no longer in the list", () => {
    assert.deepEqual(pendingItems([b], [row(a.id, "done"), row(b.id, "error")]), [b]);
  });
});

describe("rows kept for a retry", () => {
  it("keeps only the rows of photographs that were added", () => {
    const rows = [row(a.id, "done"), row(b.id, "error", "x"), row(c.id, "uploading")];
    assert.deepEqual(keepFinishedRows(rows), [row(a.id, "done")]);
    assert.deepEqual(keepFinishedRows([]), []);
  });
});

describe("failed photographs", () => {
  it("sees a failed photograph that is still in the list", () => {
    assert.equal(hasFailedRow([a, b], [row(b.id, "error")]), true);
    assert.equal(hasFailedRow([a], [row(b.id, "error")]), false);
    assert.equal(hasFailedRow([a, b], [row(a.id, "done"), row(b.id, "uploading")]), false);
    assert.equal(hasFailedRow([a, b], []), false);
  });

  it("is finished when nothing is left to send and something was added", () => {
    assert.equal(nothingLeftToSend([a], [row(a.id, "done")], 1), true);
    assert.equal(nothingLeftToSend([], [], 2), true);
    assert.equal(nothingLeftToSend([a, b], [row(a.id, "done"), row(b.id, "error")], 1), false);
    assert.equal(nothingLeftToSend([], [], 0), false);
    assert.equal(nothingLeftToSend([a], [], 0), false);
  });
});

describe("a photograph that can never be added as it is", () => {
  const rows = [row(a.id, "done"), refused(b.id), row(c.id, "error")];

  it("is not sent again, and not in what the button says it will send", () => {
    assert.deepEqual(pendingItems([a, b, c], rows), [c]);
    assert.equal(submitLabel({ busy: false, offline: false, check: false, items: [a, b, c], rows }), copy.upload.retry(1));
    assert.equal(submitLabel({ busy: false, offline: false, check: false, items: [b], rows: [refused(b.id)] }), copy.upload.submit(0), "never a Retry");
  });

  it("keeps its explanation while the others are sent again", () => {
    assert.deepEqual(keepFinishedRows(rows), [rows[0], rows[1]]);
  });

  it("does not hold back the end of the upload", () => {
    assert.equal(nothingLeftToSend([a, b], [row(a.id, "done"), refused(b.id)], 1), true);
    assert.equal(nothingLeftToSend([b], [refused(b.id)], 0), false);
  });

  it("is told apart from one that only failed, whatever the failure", () => {
    assert.deepEqual([rows[0], rows[1], rows[2]].map((each) => isRefusedRow(each!)), [false, true, false]);
    for (const failure of ["tryAgain", "wait", "signIn"] as const) assert.equal(isRefusedRow({ status: "error", failure }), false, failure);
  });
});

describe("what is said beside a photograph on its way", () => {
  const on = { offline: false, check: false, waiting: false, sent: 0, size: 100 };

  it("is that it is being sent, then that it is being checked once every byte has gone", () => {
    assert.equal(sendingNote({ ...on, sent: 99 }), copy.upload.busy);
    assert.equal(sendingNote({ ...on, sent: 100 }), copy.upload.checking);
    assert.equal(sendingNote({ ...on, size: undefined }), copy.upload.busy, "still being made ready");
  });

  it("is what it is waiting for, and the line comes first", () => {
    assert.equal(sendingNote({ ...on, waiting: true }), copy.upload.tryingAgain);
    assert.equal(sendingNote({ ...on, sent: 100, waiting: true, offline: true }), copy.upload.waitingForLine);
    assert.equal(sendingNote({ ...on, sent: 100, check: true }), copy.upload.waitingForCheck);
  });
});

describe("button label and notice", () => {
  it("offers a retry of exactly the photographs that will be sent", () => {
    const rows = [row(a.id, "done"), row(b.id, "error"), row(c.id, "error")];
    assert.equal(submitLabel({ busy: false, offline: false, check: false, items: [a, b, c], rows }), copy.upload.retry(2));
    assert.equal(submitLabel({ busy: false, offline: false, check: false, items: [a, b], rows: [row(a.id, "done"), row(b.id, "error")] }), copy.upload.retry(1));
  });

  it("keeps the usual labels when nothing failed, and shows uploading while busy", () => {
    assert.equal(submitLabel({ busy: false, offline: false, check: false, items: [a, b], rows: [] }), copy.upload.submit(2));
    assert.equal(submitLabel({ busy: true, offline: false, check: false, items: [a, b], rows: [row(b.id, "error")] }), copy.upload.busy);
    assert.equal(submitLabel({ busy: true, offline: true, check: false, items: [a, b], rows: [] }), copy.upload.waitingForLine);
    assert.equal(submitLabel({ busy: false, offline: true, check: false, items: [a, b], rows: [] }), copy.upload.submit(2));
    assert.equal(submitLabel({ busy: true, offline: false, check: true, items: [a, b], rows: [] }), copy.upload.waitingForCheck);
  });

  it("counts what the button will post, and counts nothing while there is nothing", () => {
    assert.equal(copy.upload.submit(3), "Post 3 photographs");
    assert.equal(copy.upload.submit(1), "Post 1 photograph");
    assert.equal(copy.upload.submit(0), "Post");
    assert.equal(submitLabel({ busy: false, offline: false, check: false, items: [a], rows: [] }), copy.upload.submit(1));
  });

  it("tells a member what failed, what is safe, and what a retry does", () => {
    assert.equal(
      retryNotice({ failed: 2, added: 3 }),
      `${copy.upload.notAdded(2)} ${copy.upload.keptAdded(3)} ${copy.upload.retryHint}`,
    );
    assert.equal(retryNotice({ failed: 1, added: 0 }), `${copy.upload.notAdded(1)} ${copy.upload.retryHint}`);
  });

  it("uses the singular and the plural correctly", () => {
    assert.equal(copy.upload.retry(1), "Retry 1 photograph");
    assert.equal(copy.upload.retry(3), "Retry 3 photographs");
    assert.equal(copy.upload.notAdded(1), "1 photograph was not added.");
    assert.equal(copy.upload.notAdded(2), "2 photographs were not added.");
    assert.equal(copy.upload.keptAdded(1), "1 photograph is already added and will not be sent again.");
    assert.equal(copy.upload.keptAdded(4), "4 photographs are already added and will not be sent again.");
    assert.equal(copy.upload.retryHint, "Choose Retry to send only the ones that were not added.");
  });
});

describe("what happens after an attempt", () => {
  it("offers a retry whenever anything failed, even when other photographs were added", () => {
    assert.equal(settleAttempt({ failed: 1, added: 3 }), "retry");
    assert.equal(settleAttempt({ failed: 2, added: 0 }), "retry");
  });

  it("finishes only when nothing failed and at least one photograph was added in all attempts", () => {
    assert.equal(settleAttempt({ failed: 0, added: 4 }), "finish");
    assert.equal(settleAttempt({ failed: 0, added: 1 }), "finish");
  });

  it("stays put when nothing failed and nothing was added", () => {
    assert.equal(settleAttempt({ failed: 0, added: 0 }), "stay");
  });
});
