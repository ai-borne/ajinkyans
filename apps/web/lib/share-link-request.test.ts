import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { SHARE_LINK_PATHS, listShareLinks, requestShareLink, revokeShareLinkRequest } from "./share-link-request.ts";

// What the browser asks the server about family links, always with the member's own session. The server makes, lists and
// revokes them and decides who may; these only pass on its answer, or say in the content file's words that it failed.
const url = "https://ajinkyans.com/s/token-made-by-the-server";
const linkId = "00000000-0000-4000-8000-0000000010a1";
const link = { id: linkId, kind: "batch", batchYear: 1998, createdAt: "2026-12-20T09:00:00Z", expiresAt: "2026-12-23T09:00:00Z" };

function fetcher(answer: () => Promise<Response>) {
  const calls: { path: string; init: RequestInit | undefined }[] = [];
  const fetch = (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return answer();
  };
  return { fetch, calls };
}

const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
const broken = [
  reply({ error: { html: "<b>" } }, 500),
  async () => new Response("not json", { status: 200 }),
  async () => {
    throw new TypeError("offline");
  },
];

describe("asking for a batch's family link", () => {
  it("posts the batch and its year only, with the member's session", async () => {
    const { fetch, calls } = fetcher(reply({ url, expiresAt: link.expiresAt }));
    assert.deepEqual(await requestShareLink(1998, fetch), { url });
    assert.equal(calls[0]?.path, SHARE_LINK_PATHS.make);
    assert.equal(calls[0]?.path, "/api/v1/shares");
    assert.equal(calls[0]?.init?.method, "POST");
    assert.equal(calls[0]?.init?.credentials, "include");
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { kind: "batch", batchYear: 1998 });
  });

  it("passes on the server's own sentence, and says it failed for anything else", async () => {
    assert.deepEqual(await requestShareLink(1998, fetcher(reply({ error: copy.share.familyLimit }, 429)).fetch), { error: copy.share.familyLimit });
    for (const answer of [reply({}), reply({ url: 42 }), ...broken]) {
      assert.deepEqual(await requestShareLink(1998, fetcher(answer).fetch), { error: copy.share.familyFailed });
    }
  });
});

describe("listing the member's own family links", () => {
  it("reads them with the member's session and keeps only well-formed rows", async () => {
    const { fetch, calls } = fetcher(reply({ links: [link, { ...link, id: "nope" }, { ...link, expiresAt: 7 }] }));
    assert.deepEqual(await listShareLinks(fetch), [link]);
    assert.equal(calls[0]?.path, SHARE_LINK_PATHS.make);
    assert.equal(calls[0]?.init?.method ?? "GET", "GET");
    assert.equal(calls[0]?.init?.credentials, "include");
  });

  it("throws the content file's sentence when they cannot be read", async () => {
    for (const answer of [reply({ links: "x" }), reply({ error: "no" }, 401), ...broken]) {
      await assert.rejects(listShareLinks(fetcher(answer).fetch), { message: copy.shared.loadFailed });
    }
  });
});

describe("revoking a family link", () => {
  it("posts to that link's own revoke address, by id only", async () => {
    const { fetch, calls } = fetcher(reply({ ok: true }));
    assert.equal(await revokeShareLinkRequest(linkId, fetch), true);
    assert.equal(calls[0]?.path, SHARE_LINK_PATHS.revoke(linkId));
    assert.equal(calls[0]?.path, `/api/v1/shares/${linkId}/revoke`);
    assert.equal(calls[0]?.init?.method, "POST");
  });

  it("asks nothing for an id that is not an id, and says no when the server does", async () => {
    const { fetch, calls } = fetcher(reply({ ok: true }));
    assert.equal(await revokeShareLinkRequest("../../glance/rotate", fetch), false);
    assert.equal(calls.length, 0);
    for (const answer of [reply({ error: "no" }, 404), ...broken]) assert.equal(await revokeShareLinkRequest(linkId, fetcher(answer).fetch), false);
  });
});
