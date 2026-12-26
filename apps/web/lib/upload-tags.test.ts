import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { DB_ERROR_CODES } from "@ajinkyans/core";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { withDiagnostics } from "./diagnostics-server.ts";
import { saveUploadTags } from "./upload-tags.ts";

async function save(status: number, body: unknown) {
  const sent: DiagnosticEvent[] = [];
  const answer = async () => new Response(body === null ? null : JSON.stringify(body), { status });
  const client = createClient("https://database.test", "anon", { global: { fetch: answer }, auth: { persistSession: false } });
  let saved: boolean | undefined;
  const kept: Promise<unknown>[] = [];
  await withDiagnostics(
    async () => {
      saved = await saveUploadTags(client, { photoId: "p1", userId: "u1", schoolNumbers: ["1204"] });
      return new Response();
    },
    { relay: { send: async (event) => void sent.push(event) }, limiter: { limit: async () => ({ success: true }) }, keepGoing: (work) => void kept.push(work), release: "local" },
  )(new Request("https://ajinkyans.com/api/v1/uploads"));
  await Promise.all(kept);
  return { saved, sent };
}

describe("the school numbers that come with a new photograph", () => {
  it("are reported when they cannot be saved, by the database's code alone", async () => {
    const { saved, sent } = await save(403, { code: "42501", message: "permission denied for 1204" });
    assert.equal(saved, false);
    assert.deepEqual(sent.map(({ tags }) => tags), [{ area: "tags", side: "server", step: "save", code: "42501" }]);
    // The report's own id and time are made of digits by chance, so those two may well hold these four.
    const said = sent.map((event) => ({ ...event, event_id: "", timestamp: 0 }));
    assert.doesNotMatch(JSON.stringify(said), /1204/);
  });

  it("are not when they are saved, or when the photograph is simply full", async () => {
    assert.deepEqual(await save(201, null), { saved: true, sent: [] });
    assert.deepEqual(await save(400, { code: DB_ERROR_CODES.tagsFull, message: "full" }), { saved: false, sent: [] });
  });
});
