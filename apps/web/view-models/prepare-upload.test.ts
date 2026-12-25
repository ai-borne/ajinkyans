import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_COPY_BYTES, MAX_SHRINK_SOURCE_BYTES, type MadeCopies } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { megabytes } from "../lib/megabytes.ts";
import { UploadFailure } from "../lib/upload-failure.ts";
import { prepareUpload, sentBytes } from "./prepare-upload.ts";
import { runUploadQueue, type UploadRow } from "./upload-queue.ts";

function fileOfSize(size: number, name = "a.jpg", type = "image/jpeg") {
  const file = new File([], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

const blob = (size: number) => new Blob([new Uint8Array(size)], { type: "image/jpeg" });
const made = (): MadeCopies<Blob> => ({ copies: { master: blob(300), display: blob(20), thumb: blob(1) }, width: 4000, height: 3000 });

function phone(result: () => Promise<MadeCopies<Blob> | null> = async () => made(), day: string | null = "1998-06-21") {
  const resized: string[] = [];
  const tools = {
    resize: async (file: Blob) => {
      resized.push(file instanceof File ? file.name : "");
      return result();
    },
    captureDay: async () => day,
  };
  return { resized, tools };
}

describe("preparing a photograph on the phone", () => {
  it("resizes every photograph, however small or big its file and whatever its kind", async () => {
    const { resized, tools } = phone();
    const files = [
      fileOfSize(1000, "small.jpg"),
      fileOfSize(MAX_COPY_BYTES.master * 5, "big.jpg"),
      fileOfSize(5000, "scan.png", "image/png"),
      fileOfSize(5000, "w.webp", "image/webp"),
      fileOfSize(5000, "a.heic", "image/heic"),
      fileOfSize(5000, "b.HEIC", ""),
    ];
    for (const file of files) {
      const prepared = await prepareUpload(file, tools);
      assert.deepEqual(Object.values(prepared.copies).map((part) => part.size).sort((a, b) => a - b), [1, 20, 300]);
    }
    assert.deepEqual(resized, files.map((file) => file.name));
  });

  it("never sends the original: only the copies and the day it was taken", async () => {
    const file = fileOfSize(1000);
    const prepared = await prepareUpload(file, phone().tools);
    assert.deepEqual(Object.keys(prepared).sort(), ["captureDay", "copies"]);
    assert.equal(prepared.captureDay, "1998-06-21");
    assert.ok(Object.values(prepared.copies).every((part) => part !== file));
  });

  it("sends a photograph that has no date", async () => {
    assert.equal((await prepareUpload(fileOfSize(1000), phone(undefined, null).tools)).captureDay, null);
  });

  it("does not make one ready whose date could not be looked for, so it is never added without a word", async () => {
    const { tools } = phone();
    const why = new UploadFailure("tryAgain", copy.upload.dateNotRead);
    await assert.rejects(prepareUpload(fileOfSize(1000), { ...tools, captureDay: async () => Promise.reject(why) }), why);
  });

  it("counts the bytes of all three copies, for the progress bar", async () => {
    assert.equal(sentBytes(await prepareUpload(fileOfSize(1000), phone().tools)), 321);
  });

  it("refuses an empty file, a file over the source limit, and a file that is no photograph, before opening it", async () => {
    const { resized, tools } = phone();
    await assert.rejects(prepareUpload(fileOfSize(0), tools), { message: copy.upload.choose });
    await assert.rejects(prepareUpload(fileOfSize(MAX_SHRINK_SOURCE_BYTES + 1), tools), {
      message: copy.upload.tooLarge(megabytes(MAX_SHRINK_SOURCE_BYTES)),
    });
    await assert.rejects(prepareUpload(fileOfSize(10, "a.svg", "image/svg+xml"), tools), { message: copy.upload.unreadable });
    assert.deepEqual(resized, []);
  });

  it("says why a photograph cannot be sent: not readable, a HEIC this device cannot read, or never small enough", async () => {
    const broken = phone(async () => Promise.reject(new Error("decode"))).tools;
    await assert.rejects(prepareUpload(fileOfSize(1000), broken), { message: copy.upload.unreadable });
    await assert.rejects(prepareUpload(fileOfSize(1000, "a.heic", "image/heic"), broken), { message: copy.upload.heic });
    await assert.rejects(prepareUpload(fileOfSize(1000), phone(async () => null).tools), { message: copy.upload.shrinkFailed });
    assert.match(copy.upload.heic, /JPEG/, "an Android phone's owner is told what to do instead");
  });

  it("never lets one be sent again that this device cannot make ready", async () => {
    const broken = phone(async () => Promise.reject(new Error("decode"))).tools;
    const refused = [
      prepareUpload(fileOfSize(1000, "a.heic", "image/heic"), broken),
      prepareUpload(fileOfSize(1000), broken),
      prepareUpload(fileOfSize(1000), phone(async () => null).tools),
      prepareUpload(fileOfSize(0), broken),
      prepareUpload(fileOfSize(MAX_SHRINK_SOURCE_BYTES + 1), broken),
      prepareUpload(fileOfSize(10, "a.svg", "image/svg+xml"), broken),
    ];
    for (const attempt of refused) await assert.rejects(attempt, { kind: "cannotWork" });
  });
});

describe("the upload queue with photographs that are prepared first", () => {
  it("uploads the copies, and a photograph that cannot be read only marks its own row", async () => {
    const rows: UploadRow[] = [];
    const uploaded: Array<{ name: string; size: number }> = [];
    await runUploadQueue({
      files: [fileOfSize(1000, "a.jpg"), fileOfSize(1000, "broken.jpg"), fileOfSize(1000, "c.png", "image/png")],
      prepare: (file) =>
        prepareUpload(file, phone(async () => (file.name === "broken.jpg" ? Promise.reject(new Error("decode")) : made())).tools),
      upload: async (file, body) => {
        uploaded.push({ name: file.name, size: sentBytes(body) });
      },
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });
    const final = new Map(rows.map((row) => [row.name, row]));
    assert.equal(final.get("a.jpg")?.status, "done");
    assert.equal(final.get("c.png")?.status, "done");
    assert.deepEqual([final.get("broken.jpg")?.status, final.get("broken.jpg")?.error], ["error", copy.upload.unreadable]);
    assert.deepEqual(uploaded.sort((a, b) => a.name.localeCompare(b.name)), [{ name: "a.jpg", size: 321 }, { name: "c.png", size: 321 }]);
  });
});
