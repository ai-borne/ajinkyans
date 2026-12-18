import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { uploadKeyFor } from "../lib/upload-key.ts";
import type { UploadResult } from "../lib/upload-outcome.ts";
import { runUploadAttempt } from "./upload-attempt.ts";
import { failedRow, harness, item, result } from "./upload-attempt-fixtures.ts";

describe("a reply that is lost after the server saved the photograph", () => {
  // A stand-in for the server: it saves a photograph once per key and answers a repeated key with the saved one.
  function lostReplyServer() {
    const savedByKey = new Map<string, UploadResult>();
    let replies = 0;
    return {
      savedByKey,
      keysSeen: [] as string[],
      async receive(key: string, name: string, loseReply: boolean): Promise<UploadResult> {
        this.keysSeen.push(key);
        const existing = savedByKey.get(key);
        const accepted = existing ?? result(name);
        if (!existing) savedByKey.set(key, accepted);
        replies += 1;
        if (loseReply) throw new Error(copy.upload.failed);
        return accepted;
      },
      get replies() {
        return replies;
      },
    };
  }

  it("hands the upload the photograph's own id, so its key can stay the same on a retry", async () => {
    const a = item(0, "a.jpg");
    const seen: string[] = [];
    const run = harness();
    await runUploadAttempt({
      items: [a],
      rows: [],
      ...run.base,
      upload: async (file, _body, id) => {
        seen.push(id);
        return result(file.name);
      },
    });
    assert.deepEqual(seen, [a.id]);
  });

  it("saves the photograph once, because the retry sends the same key and gets the saved photograph back", async () => {
    const a = item(0, "a.jpg");
    const keys = new Map<string, string>();
    const server = lostReplyServer();
    let lose = true;
    const run = harness();
    const upload = async (file: File, _body: Blob, id: string) => {
      const key = uploadKeyFor(keys, id, randomUUID);
      const reply = await server.receive(key, file.name, lose);
      return reply;
    };

    const first = await runUploadAttempt({ items: [a], rows: [], ...run.base, upload });
    assert.equal(first.failed, 1);
    assert.equal(first.saved.size, 0);
    assert.equal(server.savedByKey.size, 1);

    lose = false;
    const retry = await runUploadAttempt({ items: [a], rows: [failedRow(a)], ...run.base, upload });
    assert.equal(retry.failed, 0);
    assert.equal(server.savedByKey.size, 1);
    assert.equal(server.keysSeen.length, 2);
    assert.equal(server.keysSeen[0], server.keysSeen[1]);
    assert.deepEqual(retry.saved.get(a.id), result("a.jpg"));
  });

  it("gives two different photographs two different keys", async () => {
    const [a, b] = [item(0, "a.jpg"), item(1, "b.jpg")];
    const keys = new Map<string, string>();
    const server = lostReplyServer();
    const run = harness();
    await runUploadAttempt({
      items: [a, b],
      rows: [],
      ...run.base,
      upload: (file, _body, id) => server.receive(uploadKeyFor(keys, id, randomUUID), file.name, false),
    });
    assert.equal(server.savedByKey.size, 2);
  });
});
