import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import {
  hasFailedRow,
  keepFinishedRows,
  nothingLeftToSend,
  pendingItems,
  retryNotice,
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

describe("button label and notice", () => {
  it("offers a retry of exactly the photographs that will be sent", () => {
    const rows = [row(a.id, "done"), row(b.id, "error"), row(c.id, "error")];
    assert.equal(submitLabel({ busy: false, items: [a, b, c], rows }), copy.upload.retry(2));
    assert.equal(submitLabel({ busy: false, items: [a, b], rows: [row(a.id, "done"), row(b.id, "error")] }), copy.upload.retry(1));
  });

  it("keeps the usual labels when nothing failed, and shows uploading while busy", () => {
    assert.equal(submitLabel({ busy: false, items: [a, b], rows: [] }), copy.upload.submit);
    assert.equal(submitLabel({ busy: true, items: [a, b], rows: [row(b.id, "error")] }), copy.upload.busy);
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
