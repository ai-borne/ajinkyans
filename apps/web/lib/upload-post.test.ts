import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { apiErrors } from "@/content/api";
import { withDiagnostics } from "./diagnostics-server.ts";
import { joinPost, readUploadPost } from "./upload-post.ts";

const postKey = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const ownKey = "5b0c9a1e-3d47-4c58-8f0b-2f6f0d1c7a02";
const read = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return readUploadPost(form, ownKey);
};

describe("the post an upload says it is in", () => {
  it("is the phone's key and the photograph's place in it", () => {
    assert.deepEqual(read({ postKey, position: "4" }), { ok: true, post: { postKey, position: 4 } });
  });

  it("is one of the photograph's own when a page opened before there were posts names none, and the same one on a retry", () => {
    assert.deepEqual(read({}), { ok: true, post: { postKey: ownKey, position: 0 } });
  });

  it("is refused when half of it is missing or any of it is not what the phone writes", () => {
    for (const odd of [{ postKey }, { position: "0" }, { postKey: "mine", position: "0" }, { postKey, position: "-1" }, { postKey, position: "99" }]) {
      assert.deepEqual(read(odd as Record<string, string>), { ok: false }, JSON.stringify(odd));
    }
  });
});

describe("joining the post", () => {
  const fields = { occasionNote: "After the match", batchYear: 2001, house: null, occasion: null };
  const answering = (answer: { data: unknown; error: unknown }) => {
    const calls: unknown[] = [];
    const client = { rpc: async (name: string, args: unknown) => (calls.push([name, args]), answer) } as unknown as Parameters<typeof joinPost>[0];
    return { calls, join: () => joinPost(client, { postKey, position: 0 }, fields) };
  };

  it("sends the key and the words, and names no member: whose post it is comes from the session", async () => {
    const { calls, join } = answering({ data: "the post", error: null });
    assert.deepEqual(await join(), { ok: true, postId: "the post" });
    assert.deepEqual(calls, [["join_post", { p_post_key: postKey, p_caption: "After the match", p_batch_year: 2001, p_house: null, p_occasion: null }]]);
  });

  it("says in plain words that the post is gone, and never passes on the database's own", async () => {
    assert.deepEqual(await answering({ data: null, error: null }).join(), { ok: false, status: 400, error: apiErrors.postGone });
    const refused = await answering({ data: null, error: { code: "42501", message: "secret detail" } }).join();
    assert.deepEqual(refused, { ok: false, status: 400, error: apiErrors.saveFailed });
  });

  it("reports a refusal by the database's code alone, and nothing of the caption", async () => {
    const reportsFor = async (code: string) => {
      const sent: DiagnosticEvent[] = [];
      const kept: Promise<unknown>[] = [];
      const joining = async () => (await answering({ data: null, error: { code, message: "After the match" } }).join(), new Response());
      await withDiagnostics(joining, {
        relay: { send: async (event) => void sent.push(event) },
        limiter: { limit: async () => ({ success: true }) },
        keepGoing: (work) => void kept.push(work),
        release: "local",
      })(new Request("https://ajinkyans.com/api/v1/uploads"));
      await Promise.all(kept);
      return sent;
    };
    const [report, ...more] = await reportsFor("23514");
    assert.deepEqual([report?.tags, more], [{ area: "upload", side: "server", step: "save", status: 400, code: "23514" }, []]);
    assert.doesNotMatch(JSON.stringify(report), /After the match/);
    // Too many, a full post and trouble on the line have their own answers.
    assert.deepEqual(await reportsFor("P4290"), []);
  });
});
