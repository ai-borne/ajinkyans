import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CloudflareEnv } from "./env.ts";
import { deletePhotoObjects, getPhotoObject, putPhotoObject } from "./r2.ts";
import { createTimingLog, runWithTimingLog } from "./server-timing.ts";

type Bucket = CloudflareEnv["PHOTOS_BUCKET"];

function env(partial: Partial<CloudflareEnv>): CloudflareEnv {
  return partial as CloudflareEnv;
}

describe("storage timing", () => {
  const bucket = {
    put: async () => undefined,
    get: async () => ({ body: new ReadableStream(), httpEtag: "e", size: 1 }),
    delete: async () => undefined,
  };
  const bound = env({ PHOTOS_BUCKET: bucket as unknown as Bucket });
  const key = "photos/abc/thumb.jpg";

  it("times a read, a write and a delete as their own entries, named for the bound bucket", async () => {
    const log = createTimingLog();
    await runWithTimingLog(log, async () => {
      await putPhotoObject(bound, key, new Uint8Array([1]));
      await getPhotoObject(bound, key);
      await deletePhotoObjects(bound, [key]);
    });
    const header = log.header();
    assert.match(header, /r2-write;dur=[\d.]+;desc="binding"/);
    assert.match(header, /r2-read;dur=[\d.]+;desc="binding"/);
    assert.match(header, /r2-delete;dur=[\d.]+;desc="binding"/);
  });

  it("never puts a photograph's id or key in the timing header", async () => {
    const log = createTimingLog();
    await runWithTimingLog(log, () => putPhotoObject(bound, key, new Uint8Array([1])));
    assert.doesNotMatch(log.header(), /abc|photos\//);
  });
});
