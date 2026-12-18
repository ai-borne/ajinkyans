import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_SHRINK_SOURCE_BYTES, MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { megabytes } from "../lib/megabytes.ts";
import { prepareUpload } from "./prepare-upload.ts";
import { runUploadQueue, type UploadRow } from "./upload-queue.ts";

function fileOfSize(size: number, name = "a.jpg", type = "image/jpeg") {
  const file = new File([], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function smallBlob(size = 1000) {
  return new Blob([new Uint8Array(size)], { type: "image/webp" });
}

function recorder(result: () => Promise<Blob>) {
  const calls: Array<{ name: string; maxBytes: number }> = [];
  const shrink = async (file: Blob, maxBytes: number) => {
    calls.push({ name: file instanceof File ? file.name : "", maxBytes });
    return result();
  };
  return { calls, shrink };
}

describe("prepare upload", () => {
  it("sends a photograph at or under the limit untouched", async () => {
    const { calls, shrink } = recorder(async () => smallBlob());
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      const file = fileOfSize(MAX_UPLOAD_BYTES, "a", type);
      assert.equal(await prepareUpload(file, shrink), file);
    }
    assert.equal(calls.length, 0);
  });

  it("shrinks a photograph over the limit instead of refusing it", async () => {
    const shrunk = smallBlob(4000);
    const { calls, shrink } = recorder(async () => shrunk);
    const file = fileOfSize(MAX_UPLOAD_BYTES + 1, "big.jpg");
    assert.equal(await prepareUpload(file, shrink), shrunk);
    assert.deepEqual(calls, [{ name: "big.jpg", maxBytes: MAX_UPLOAD_BYTES }]);
  });

  it("shrinks a large PNG and a large WebP too", async () => {
    const { calls, shrink } = recorder(async () => smallBlob());
    await prepareUpload(fileOfSize(MAX_UPLOAD_BYTES * 3, "scan.png", "image/png"), shrink);
    await prepareUpload(fileOfSize(MAX_UPLOAD_BYTES * 2, "w.webp", "image/webp"), shrink);
    assert.equal(calls.length, 2);
  });

  it("always converts HEIC, whatever its size", async () => {
    const converted = smallBlob(2000);
    const { calls, shrink } = recorder(async () => converted);
    const small = fileOfSize(1000, "a.heic", "image/heic");
    assert.equal(await prepareUpload(small, shrink), converted);
    const large = fileOfSize(MAX_UPLOAD_BYTES + 5, "b.heic", "image/heic");
    assert.equal(await prepareUpload(large, shrink), converted);
    assert.equal(calls.length, 2);
  });

  it("refuses an empty file with the choose message and never shrinks it", async () => {
    const { calls, shrink } = recorder(async () => smallBlob());
    await assert.rejects(prepareUpload(fileOfSize(0), shrink), { message: copy.upload.choose });
    assert.equal(calls.length, 0);
  });

  it("refuses a file over the source limit before decoding it", async () => {
    const { calls, shrink } = recorder(async () => smallBlob());
    await assert.rejects(prepareUpload(fileOfSize(MAX_SHRINK_SOURCE_BYTES + 1), shrink), {
      message: copy.upload.tooLarge(megabytes(MAX_SHRINK_SOURCE_BYTES)),
    });
    assert.equal(calls.length, 0);
  });

  it("does not try to shrink an SVG or another kind of file over the limit", async () => {
    const { calls, shrink } = recorder(async () => smallBlob());
    const svg = fileOfSize(MAX_UPLOAD_BYTES + 1, "a.svg", "image/svg+xml");
    await assert.rejects(prepareUpload(svg, shrink), {
      message: copy.upload.tooLarge(megabytes(MAX_UPLOAD_BYTES)),
    });
    const gif = fileOfSize(MAX_UPLOAD_BYTES + 1, "a.gif", "image/gif");
    await assert.rejects(prepareUpload(gif, shrink));
    assert.equal(calls.length, 0);
  });

  it("says the HEIC message when a HEIC cannot be read, and the shrink message for other photographs", async () => {
    const { shrink } = recorder(async () => {
      throw new Error("decode");
    });
    await assert.rejects(prepareUpload(fileOfSize(1000, "a.heic", "image/heic"), shrink), {
      message: copy.upload.heic,
    });
    await assert.rejects(prepareUpload(fileOfSize(MAX_UPLOAD_BYTES + 1, "a.jpg"), shrink), {
      message: copy.upload.shrinkFailed,
    });
  });

  it("refuses a result that is still over the limit, even if the shrinker claims success", async () => {
    const { shrink } = recorder(async () => smallBlob(MAX_UPLOAD_BYTES + 1));
    await assert.rejects(prepareUpload(fileOfSize(MAX_UPLOAD_BYTES * 2, "a.jpg"), shrink), {
      message: copy.upload.shrinkFailed,
    });
  });

  it("refuses a result that is empty", async () => {
    const { shrink } = recorder(async () => smallBlob(0));
    await assert.rejects(prepareUpload(fileOfSize(MAX_UPLOAD_BYTES * 2, "a.jpg"), shrink), {
      message: copy.upload.shrinkFailed,
    });
  });
});

describe("upload queue with big photographs", () => {
  it("uploads the shrunk copy of a big photograph, and a failed shrink only marks its own row", async () => {
    const shrunk = smallBlob(3000);
    const uploaded: Array<{ name: string; size: number }> = [];
    const rows: UploadRow[] = [];
    const shrink = async (file: Blob) => {
      if (file instanceof File && file.name === "broken.jpg") throw new Error("decode");
      return shrunk;
    };
    await runUploadQueue({
      files: [
        fileOfSize(1000, "small.jpg"),
        fileOfSize(MAX_UPLOAD_BYTES * 2, "big.jpg"),
        fileOfSize(MAX_UPLOAD_BYTES * 2, "broken.jpg"),
      ],
      prepare: (file) => prepareUpload(file, shrink),
      upload: async (file, body) => {
        uploaded.push({ name: file.name, size: body.size });
      },
      onRow: (row) => rows.push(row),
      onBusy: () => undefined,
    });

    const final = new Map<string, UploadRow>();
    for (const row of rows) final.set(row.name, row);
    assert.equal(final.get("small.jpg")?.status, "done");
    assert.equal(final.get("big.jpg")?.status, "done");
    assert.equal(final.get("broken.jpg")?.status, "error");
    assert.equal(final.get("broken.jpg")?.error, copy.upload.shrinkFailed);
    assert.ok(uploaded.every((item) => item.size <= MAX_UPLOAD_BYTES));
    assert.deepEqual(uploaded.map((item) => item.name).sort(), ["big.jpg", "small.jpg"]);
    assert.equal(uploaded.find((item) => item.name === "big.jpg")?.size, 3000);
  });
});
