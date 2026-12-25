import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { overallProgress, photoTransfers, type PhotoTransfer } from "./upload-progress.ts";

const photo = (id: string, state: PhotoTransfer["state"], sent = 0, size = 1000): PhotoTransfer => ({ id, size, sent, state });

describe("overall upload progress", () => {
  it("is 0% before anything is sent, with nothing chosen and with photographs waiting", () => {
    assert.deepEqual(overallProgress([]), { percent: 0, saved: 0, failed: 0, total: 0 });
    const waiting = overallProgress([photo("a", "waiting"), photo("b", "waiting")]);
    assert.equal(waiting.percent, 0);
    assert.equal(waiting.total, 2);
  });

  it("adds up the bytes each photograph has sent, weighted by size", () => {
    const result = overallProgress([photo("a", "sending", 500, 1000), photo("b", "waiting", 0, 3000)]);
    assert.equal(result.percent, 12);
    const half = overallProgress([photo("a", "saved", 1000, 1000), photo("b", "sending", 1000, 3000)]);
    assert.equal(half.percent, 50);
  });

  it("is 100% only when every photograph is saved", () => {
    assert.equal(overallProgress([photo("a", "saved", 1000), photo("b", "saved", 1000)]).percent, 100);
    // Every byte has left the phone, but the server has not saved the last one yet.
    const sentNotSaved = overallProgress([photo("a", "saved", 1000), photo("b", "sending", 1000)]);
    assert.equal(sentNotSaved.percent, 99);
    assert.equal(sentNotSaved.saved, 1);
  });

  it("shows a failed photograph as failed and does not count it as done", () => {
    const result = overallProgress([photo("a", "saved", 1000), photo("b", "failed", 700)]);
    assert.equal(result.failed, 1);
    assert.equal(result.saved, 1);
    assert.equal(result.percent, 50);
    assert.notEqual(result.percent, 100);
  });

  it("carries on counting when a failed photograph is retried", () => {
    const first = overallProgress([photo("a", "saved", 1000), photo("b", "failed", 700)]);
    const retrying = overallProgress([photo("a", "saved", 1000), photo("b", "sending", 0)]);
    const further = overallProgress([photo("a", "saved", 1000), photo("b", "sending", 500)]);
    const done = overallProgress([photo("a", "saved", 1000), photo("b", "saved", 1000)]);
    assert.equal(retrying.percent, first.percent);
    assert.equal(retrying.failed, 0);
    assert.ok(further.percent > retrying.percent);
    assert.equal(done.percent, 100);
  });

  it("never reports more than a photograph's own size, less than nothing, or a broken number", () => {
    assert.equal(overallProgress([photo("a", "sending", 5000, 1000), photo("b", "waiting")]).percent, 50);
    assert.equal(overallProgress([photo("a", "sending", -10, 1000)]).percent, 0);
    assert.equal(overallProgress([photo("a", "sending", Number.NaN, 1000)]).percent, 0);
    assert.equal(overallProgress([photo("a", "saved", 0, 0)]).percent, 100);
  });
});

describe("photograph transfers", () => {
  const items = [
    { id: "1:a.jpg", file: { size: 1000 } },
    { id: "2:b.jpg", file: { size: 2000 } },
    { id: "3:c.jpg", file: { size: 3000 } },
    { id: "4:d.jpg", file: { size: 4000 } },
  ];
  const rows = [
    { id: "1:a.jpg", status: "done" as const, error: null },
    { id: "2:b.jpg", status: "error" as const, error: "x" },
    { id: "3:c.jpg", status: "uploading" as const, error: null },
  ];

  it("reads each row as saved, failed, sending or waiting", () => {
    const transfers = photoTransfers({ items, rows, sent: { "3:c.jpg": 1500 }, sizes: {} });
    assert.deepEqual(
      transfers.map((entry) => [entry.id, entry.state, entry.sent]),
      [
        ["1:a.jpg", "saved", 1000],
        ["2:b.jpg", "failed", 0],
        ["3:c.jpg", "sending", 1500],
        ["4:d.jpg", "waiting", 0],
      ],
    );
  });

  it("weighs a photograph by the size that is actually sent once that is known", () => {
    const transfers = photoTransfers({ items, rows, sent: {}, sizes: { "3:c.jpg": 600 } });
    assert.equal(transfers.find((entry) => entry.id === "3:c.jpg")?.size, 600);
    assert.equal(transfers.find((entry) => entry.id === "4:d.jpg")?.size, 4000);
  });

  it("leaves out one that can never be added: it has its explanation, and the others can still come to 100%", () => {
    const refused = [{ id: "1:a.jpg", status: "done" as const, error: null }, { id: "2:b.jpg", status: "error" as const, error: "x", failure: "cannotWork" as const }];
    const transfers = photoTransfers({ items: items.slice(0, 2), rows: refused, sent: {}, sizes: {} });
    assert.deepEqual(overallProgress(transfers), { percent: 100, saved: 1, failed: 0, total: 1 });
  });

  it("leaves out a photograph that was removed, so only the ones left are counted", () => {
    const left = items.filter((item) => item.id !== "4:d.jpg");
    const result = overallProgress(photoTransfers({ items: left, rows, sent: {}, sizes: {} }));
    assert.equal(result.total, 3);
  });
});
