import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@ajinkyans/core";
import { findSavedUpload, isDuplicateKeyError, readUploadKey, replayResult } from "./upload-replay.ts";

describe("reading the upload key from the request", () => {
  it("treats a missing key as no key, so a page opened before this change still uploads", () => {
    assert.deepEqual(readUploadKey(null), { ok: true, key: null });
  });

  it("accepts a real key", () => {
    const key = randomUUID();
    assert.deepEqual(readUploadKey(key), { ok: true, key });
  });

  it("refuses anything that is not a real key, including blanks, files and long text", () => {
    const refused = ["", " ", "photo-1", `${randomUUID()}x`, "x".repeat(100_000), new File([new Uint8Array(1)], "k.jpg")];
    for (const value of refused) assert.deepEqual(readUploadKey(value), { ok: false });
  });
});

describe("answering a retry with the photograph that was already saved", () => {
  it("answers with the saved photograph and says it is clear only when it is clear", () => {
    const id = randomUUID();
    assert.deepEqual(replayResult({ id, moderation_status: "clear" }), { id, moderation: "clear" });
    for (const status of ["pending", "quarantined", "rejected"] as const) {
      assert.deepEqual(replayResult({ id, moderation_status: status }), { id, moderation: "quarantined" });
    }
  });

  it("recognises the database's duplicate-key error and nothing else", () => {
    assert.equal(isDuplicateKeyError("23505"), true);
    for (const code of ["P4290", "23503", "42501", "", undefined]) assert.equal(isDuplicateKeyError(code), false);
  });
});

type Call = { table: string; columns: string; filters: [string, unknown][] };

function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, columns: "", filters: [] };
      calls.push(call);
      const query = {
        select(columns: string) {
          call.columns = columns;
          return query;
        },
        eq(column: string, value: unknown) {
          call.filters.push([column, value]);
          return query;
        },
        maybeSingle: async () => result,
      };
      return query;
    },
  };
  return { client: client as unknown as SupabaseClient<Database>, calls };
}

describe("looking up an upload that may already be saved", () => {
  const userId = randomUUID();
  const key = randomUUID();

  it("asks only for this member's photograph with this key", async () => {
    const saved = { id: randomUUID(), moderation_status: "clear" };
    const { client, calls } = fakeClient({ data: saved, error: null });
    assert.deepEqual(await findSavedUpload(client, userId, key), saved);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.table, "photos");
    assert.equal(calls[0]?.columns, "id, moderation_status");
    assert.deepEqual(calls[0]?.filters, [
      ["uploader_id", userId],
      ["upload_key", key],
    ]);
  });

  it("finds nothing when there is no saved photograph, or when the lookup fails", async () => {
    assert.equal(await findSavedUpload(fakeClient({ data: null, error: null }).client, userId, key), null);
    const failed = fakeClient({ data: null, error: { code: "XX000", message: "down" } });
    assert.equal(await findSavedUpload(failed.client, userId, key), null);
  });
});
