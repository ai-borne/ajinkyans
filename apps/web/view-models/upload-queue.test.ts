import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { UploadFailure } from "../lib/upload-failure.ts";
import { prepareUpload } from "./prepare-upload.ts";
import { dropPhoto, runUploadQueue, type UploadRow } from "./upload-queue.ts";

function namedFile(name: string, type = "image/jpeg") {
  return new File([Uint8Array.from([1, 2, 3])], name, { type });
}

describe("upload queue", () => {
  it("runs two files at a time", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    let started = 0;
    let release: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => {
      release = resolve;
    });
    let bothStarted: () => void = () => undefined;
    const twoRunning = new Promise<void>((resolve) => {
      bothStarted = resolve;
    });

    const task = runUploadQueue({
      files: [namedFile("a.jpg"), namedFile("b.jpg"), namedFile("c.jpg")],
      prepare: async (file) => file,
      upload: async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        started += 1;
        if (started === 2) bothStarted();
        await opened;
        inFlight -= 1;
      },
      onRow: () => undefined,
      onBusy: () => undefined,
    });

    await twoRunning;
    assert.equal(inFlight, 2);
    assert.equal(maxInFlight, 2);
    release();
    await task;
    assert.equal(maxInFlight, 2);
  });

  it("marks only the HEIC row when that file cannot be decoded", async () => {
    const rows: UploadRow[] = [];
    await runUploadQueue({
      files: [namedFile("a.jpg"), namedFile("b.heic", "image/heic"), namedFile("c.png", "image/png")],
      prepare: (file) =>
        prepareUpload(file, {
          resize: async (chosen) => {
            if (chosen.type === "image/heic") throw new Error("decode");
            return { copies: { master: chosen, display: chosen, thumb: chosen }, width: 4, height: 3 };
          },
          captureDay: async () => null,
          ready: async () => undefined,
          report: () => undefined,
        }),
      upload: async () => undefined,
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });
    const final = new Map<string, UploadRow>();
    for (const row of rows) final.set(row.name, row);
    assert.equal(final.get("a.jpg")?.status, "done");
    assert.equal(final.get("c.png")?.status, "done");
    assert.equal(final.get("b.heic")?.status, "error");
    assert.equal(final.get("b.heic")?.error, copy.upload.heic);
  });

  it("clears the busy flag when decode throws", async () => {
    const flags: boolean[] = [];
    await runUploadQueue({
      files: [namedFile("scan.heic", "image/heic")],
      prepare: async () => {
        throw new Error(copy.upload.heic);
      },
      upload: async () => {
        throw new Error("should not upload");
      },
      onRow: () => undefined,
      onBusy: (busy) => flags.push(busy),
    });
    assert.equal(flags[0], true);
    assert.equal(flags[flags.length - 1], false);
  });

  it("records a thrown prepare on the second file and still uploads the first", async () => {
    const uploaded: string[] = [];
    const rows: UploadRow[] = [];
    await runUploadQueue({
      files: [namedFile("a.jpg"), namedFile("b.jpg"), namedFile("c.png", "image/png")],
      prepare: async (file) => {
        if (file.name === "b.jpg") throw new UploadFailure("tryAgain", copy.upload.rowFailed);
        return file;
      },
      upload: async (file) => {
        uploaded.push(file.name);
      },
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });
    const final = new Map<string, UploadRow>();
    for (const row of rows) final.set(row.name, row);
    assert.equal(final.get("a.jpg")?.status, "done");
    assert.equal(final.get("b.jpg")?.status, "error");
    assert.equal(final.get("b.jpg")?.error, copy.upload.rowFailed);
    assert.equal(final.get("c.png")?.status, "done");
    assert.deepEqual(uploaded, ["a.jpg", "c.png"]);
  });
});

describe("removing a photograph while the queue works", () => {
  const listed = ["a.jpg", "b.jpg", "c.jpg"].map((name, index) => ({ id: `${index}:${name}`, file: namedFile(name), previewUrl: `blob:${name}` }));

  it("takes out only that photograph and lets go of only its preview address", () => {
    const freed: string[] = [];
    const left = dropPhoto(listed, "1:b.jpg", (url) => freed.push(url));
    assert.deepEqual(left.map((item) => item.file.name), ["a.jpg", "c.jpg"]);
    assert.deepEqual(freed, ["blob:b.jpg"]);
    assert.equal(listed.length, 3, "the list it was given is not changed");
  });

  it("lets go of the address of its small copy too, when it has one", () => {
    const freed: string[] = [];
    dropPhoto([{ id: "0:a.heic", previewUrl: "blob:a", copyUrl: "blob:copy of a" }, { id: "1:b.heic", previewUrl: "blob:b", copyUrl: "blob:copy of b" }], "0:a.heic", (url) => freed.push(url));
    assert.deepEqual(freed, ["blob:a", "blob:copy of a"]);
  });

  it("changes nothing and frees nothing for a photograph that is not in the list", () => {
    const freed: string[] = [];
    const left = dropPhoto(listed, "9:gone.jpg", (url) => freed.push(url));
    assert.equal(left.length, 3);
    assert.deepEqual(freed, []);
  });

  it("skips a photograph removed while it is being prepared, and still adds the others", async () => {
    const freed: string[] = [];
    let items = listed;
    const removed = new Set<number>();
    const uploaded: string[] = [];
    const rows: UploadRow[] = [];
    let finishB: () => void = () => undefined;
    const preparingB = new Promise<void>((resolve) => {
      finishB = resolve;
    });
    let bStarted: () => void = () => undefined;
    const bIsPreparing = new Promise<void>((resolve) => {
      bStarted = resolve;
    });

    const task = runUploadQueue({
      files: items.map((item) => item.file),
      prepare: async (file) => {
        if (file.name === "b.jpg") {
          bStarted();
          await preparingB;
        }
        return file;
      },
      upload: async (file) => {
        uploaded.push(file.name);
      },
      cancelled: (index) => removed.has(index),
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });

    await bIsPreparing;
    removed.add(1);
    items = dropPhoto(items, "1:b.jpg", (url) => freed.push(url));
    finishB();
    await task;

    assert.deepEqual(uploaded.sort(), ["a.jpg", "c.jpg"]);
    assert.deepEqual(items.map((item) => item.file.name), ["a.jpg", "c.jpg"]);
    assert.deepEqual(freed, ["blob:b.jpg"]);
    const final = new Map(rows.map((row) => [row.name, row]));
    assert.equal(final.get("a.jpg")?.status, "done");
    assert.equal(final.get("c.jpg")?.status, "done");
    assert.equal(final.get("b.jpg")?.status, "uploading", "it was never marked done or failed");
  });

  it("never starts a photograph that was removed before its turn", async () => {
    const prepared: string[] = [];
    const rows: UploadRow[] = [];
    await runUploadQueue({
      files: [namedFile("a.jpg"), namedFile("b.jpg"), namedFile("c.jpg")],
      prepare: async (file) => {
        prepared.push(file.name);
        return file;
      },
      upload: async () => undefined,
      cancelled: (index) => index === 2,
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });
    assert.deepEqual(prepared.sort(), ["a.jpg", "b.jpg"]);
    assert.equal(rows.some((row) => row.name === "c.jpg"), false);
  });

  it("does not report a failure for a removed photograph whose preparation then fails", async () => {
    const removed = new Set<number>();
    const rows: UploadRow[] = [];
    await runUploadQueue({
      files: [namedFile("a.jpg"), namedFile("b.heic", "image/heic")],
      prepare: async (file) => {
        if (file.name === "b.heic") {
          removed.add(1);
          throw new Error(copy.upload.heic);
        }
        return file;
      },
      upload: async () => undefined,
      cancelled: (index) => removed.has(index),
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });
    assert.equal(rows.some((row) => row.status === "error"), false);
  });

  it("works as before when nothing is removed", async () => {
    const uploaded: string[] = [];
    await runUploadQueue({
      files: [namedFile("a.jpg"), namedFile("b.jpg")],
      prepare: async (file) => file,
      upload: async (file) => {
        uploaded.push(file.name);
      },
      onRow: () => undefined,
      onBusy: () => undefined,
    });
    assert.deepEqual(uploaded.sort(), ["a.jpg", "b.jpg"]);
  });
});
