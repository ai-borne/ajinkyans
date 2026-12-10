import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy.ts";
import { prepareUploadFile, runUploadQueue, type UploadRow } from "./upload-queue.ts";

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
        prepareUploadFile(file, async () => {
          throw new Error(copy.upload.heic);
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
        if (file.name === "b.jpg") throw new Error(copy.upload.rowFailed);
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

  it("leaves JPEG, PNG, and WebP on the original file", async () => {
    let decoded = 0;
    const jpeg = namedFile("a.jpg", "image/jpeg");
    const png = namedFile("b.png", "image/png");
    const webp = namedFile("c.webp", "image/webp");
    const decode = async (file: File) => {
      decoded += 1;
      return file;
    };
    assert.equal(await prepareUploadFile(jpeg, decode), jpeg);
    assert.equal(await prepareUploadFile(png, decode), png);
    assert.equal(await prepareUploadFile(webp, decode), webp);
    assert.equal(decoded, 0);
  });
});
