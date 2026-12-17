import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy.ts";
import { keepFinishedRows } from "../lib/upload-retry.ts";
import { applyProgressRow, type ProgressRow } from "../lib/upload-selection.ts";
import type { UploadResult } from "../lib/upload-outcome.ts";
import { runUploadAttempt, type AttemptItem } from "./upload-attempt.ts";
import type { UploadRow } from "./upload-queue.ts";

function item(index: number, name: string): AttemptItem {
  return { id: `${index}:${name}:3:1`, file: new File([Uint8Array.from([1, 2, 3])], name, { type: "image/jpeg" }) };
}

function result(name: string): UploadResult {
  return { id: `saved-${name}`, moderation: "clear" };
}

function done(source: AttemptItem): ProgressRow {
  return { id: source.id, status: "done", error: null };
}

function failedRow(source: AttemptItem): ProgressRow {
  return { id: source.id, status: "error", error: copy.upload.failed };
}

function harness(failNames: string[] = []) {
  const prepared: string[] = [];
  const uploaded: string[] = [];
  const rows: UploadRow[] = [];
  const busy: boolean[] = [];
  const base = {
    prepare: async (file: File) => {
      prepared.push(file.name);
      return file;
    },
    upload: async (file: File) => {
      if (failNames.includes(file.name)) throw new Error(copy.upload.failed);
      uploaded.push(file.name);
      return result(file.name);
    },
    onRow: (row: UploadRow) => rows.push(row),
    onBusy: (value: boolean) => busy.push(value),
  };
  return { base, prepared, uploaded, rows, busy };
}

describe("one upload attempt", () => {
  it("sends every photograph the first time and remembers what was saved, by photograph", async () => {
    const [a, b, c] = [item(0, "a.jpg"), item(1, "b.jpg"), item(2, "c.jpg")];
    const run = harness();
    const outcome = await runUploadAttempt({ items: [a, b, c], rows: [], ...run.base });
    assert.deepEqual(run.uploaded.sort(), ["a.jpg", "b.jpg", "c.jpg"]);
    assert.equal(outcome.failed, 0);
    assert.equal(outcome.sent, 3);
    assert.deepEqual([...outcome.saved.keys()].sort(), [a.id, b.id, c.id].sort());
    assert.deepEqual(outcome.saved.get(b.id), result("b.jpg"));
    assert.ok(run.rows.every((row) => [a.id, b.id, c.id].includes(row.id)));
  });

  it("sends only the photograph that failed and never touches one that was added", async () => {
    const [a, b, c] = [item(0, "a.jpg"), item(1, "b.jpg"), item(2, "c.jpg")];
    const run = harness();
    const outcome = await runUploadAttempt({ items: [a, b, c], rows: [done(a), failedRow(b), done(c)], ...run.base });
    assert.deepEqual(run.prepared, ["b.jpg"]);
    assert.deepEqual(run.uploaded, ["b.jpg"]);
    assert.equal(outcome.sent, 1);
    assert.deepEqual([...outcome.saved.keys()], [b.id]);
    assert.ok(run.rows.every((row) => row.id === b.id));
  });

  it("sends a newly chosen photograph together with the failed one, and still skips the added one", async () => {
    const [a, b, d] = [item(0, "a.jpg"), item(1, "b.jpg"), item(2, "d.jpg")];
    const run = harness();
    const outcome = await runUploadAttempt({ items: [a, b, d], rows: [done(a), failedRow(b)], ...run.base });
    assert.deepEqual(run.uploaded.sort(), ["b.jpg", "d.jpg"]);
    assert.deepEqual([...outcome.saved.keys()].sort(), [b.id, d.id].sort());
  });

  it("counts a photograph that failed and keeps it out of the saved ones", async () => {
    const [a, b] = [item(0, "a.jpg"), item(1, "b.jpg")];
    const run = harness(["b.jpg"]);
    const outcome = await runUploadAttempt({ items: [a, b], rows: [], ...run.base });
    assert.equal(outcome.failed, 1);
    assert.equal(outcome.sent, 2);
    assert.deepEqual([...outcome.saved.keys()], [a.id]);
    const last = new Map(run.rows.map((row) => [row.id, row]));
    assert.equal(last.get(a.id)?.status, "done");
    assert.equal(last.get(b.id)?.status, "error");
    assert.equal(last.get(b.id)?.error, copy.upload.failed);
  });

  it("counts a photograph that could not be prepared as failed, so a retry sends it again", async () => {
    const [a, b] = [item(0, "a.jpg"), item(1, "b.jpg")];
    const run = harness();
    const outcome = await runUploadAttempt({
      items: [a, b],
      rows: [],
      ...run.base,
      prepare: async (file) => {
        if (file.name === "b.jpg") throw new Error(copy.upload.shrinkFailed);
        return file;
      },
    });
    assert.equal(outcome.failed, 1);
    const last = new Map(run.rows.map((row) => [row.id, row]));
    assert.equal(last.get(b.id)?.error, copy.upload.shrinkFailed);
  });

  it("does nothing, and does not flash the busy state, when every photograph was already added", async () => {
    const [a, b] = [item(0, "a.jpg"), item(1, "b.jpg")];
    const run = harness();
    const outcome = await runUploadAttempt({ items: [a, b], rows: [done(a), done(b)], ...run.base });
    assert.deepEqual(outcome, { saved: new Map(), failed: 0, sent: 0 });
    assert.deepEqual(run.prepared, []);
    assert.deepEqual(run.uploaded, []);
    assert.deepEqual(run.busy, []);
  });

  it("clears the busy state when the attempt ends", async () => {
    const run = harness(["a.jpg"]);
    await runUploadAttempt({ items: [item(0, "a.jpg")], rows: [], ...run.base });
    assert.deepEqual(run.busy, [true, false]);
  });
});

describe("an attempt that stops unexpectedly", () => {
  it("has already reported each accepted photograph, so a retry will not send it again", async () => {
    const [a, b] = [item(0, "a.jpg"), item(1, "b.jpg")];
    const run = harness();
    const reported = new Map<string, UploadResult>();
    await assert.rejects(
      runUploadAttempt({
        items: [a, b],
        rows: [],
        ...run.base,
        onSaved: (id, accepted) => reported.set(id, accepted),
        onRow: (row) => {
          if (row.id === b.id && row.status === "uploading") throw new Error(copy.upload.failed);
          run.rows.push(row);
        },
      }),
    );
    // The other photograph keeps uploading after the stop, so give it a turn to finish.
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(run.uploaded, ["a.jpg"]);
    assert.deepEqual([...reported.keys()], [a.id]);
    assert.deepEqual(reported.get(a.id), result("a.jpg"));
  });

  it("reports every accepted photograph as it is accepted and keeps the same summary at the end", async () => {
    const [a, b] = [item(0, "a.jpg"), item(1, "b.jpg")];
    const run = harness(["b.jpg"]);
    const reported: string[] = [];
    const outcome = await runUploadAttempt({
      items: [a, b],
      rows: [],
      ...run.base,
      onSaved: (id) => reported.push(id),
    });
    assert.deepEqual(reported, [a.id]);
    assert.deepEqual([...outcome.saved.keys()], [a.id]);
  });
});

describe("a failure followed by a retry", () => {
  it("uploads every photograph exactly once, and the retry sends only the one that failed", async () => {
    const items = [item(0, "a.jpg"), item(1, "b.jpg"), item(2, "c.jpg"), item(3, "d.jpg")];
    const received: string[] = [];
    const attempts: string[][] = [];
    let bFails = true;
    let rows: ProgressRow[] = [];
    const saved = new Map<string, UploadResult>();

    async function attempt() {
      const sentThisTime: string[] = [];
      attempts.push(sentThisTime);
      rows = keepFinishedRows(rows);
      const outcome = await runUploadAttempt({
        items,
        rows,
        prepare: async (file) => file,
        upload: async (file) => {
          sentThisTime.push(file.name);
          if (file.name === "b.jpg" && bFails) throw new Error(copy.upload.failed);
          received.push(file.name);
          return result(file.name);
        },
        onRow: (row) => {
          rows = applyProgressRow(rows, row);
        },
        onBusy: () => undefined,
      });
      for (const [id, saveResult] of outcome.saved) saved.set(id, saveResult);
      return outcome;
    }

    const first = await attempt();
    assert.equal(first.failed, 1);
    assert.deepEqual(attempts[0].sort(), ["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
    assert.equal(saved.size, 3);

    bFails = false;
    const second = await attempt();
    assert.equal(second.failed, 0);
    assert.deepEqual(attempts[1], ["b.jpg"]);
    assert.equal(saved.size, 4);
    assert.deepEqual(received.sort(), ["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
  });

  it("keeps working through two failures in a row before it succeeds", async () => {
    const items = [item(0, "a.jpg"), item(1, "b.jpg")];
    const sent: string[] = [];
    let failuresLeft = 2;
    let rows: ProgressRow[] = [];
    for (let round = 0; round < 3; round += 1) {
      rows = keepFinishedRows(rows);
      await runUploadAttempt({
        items,
        rows,
        prepare: async (file) => file,
        upload: async (file) => {
          sent.push(file.name);
          if (file.name === "b.jpg" && failuresLeft > 0) {
            failuresLeft -= 1;
            throw new Error(copy.upload.failed);
          }
          return result(file.name);
        },
        onRow: (row) => {
          rows = applyProgressRow(rows, row);
        },
        onBusy: () => undefined,
      });
    }
    assert.deepEqual(sent.sort(), ["a.jpg", "b.jpg", "b.jpg", "b.jpg"]);
  });
});
