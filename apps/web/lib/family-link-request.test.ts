import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { FAMILY_LINK_PATHS, requestFamilyLink } from "./family-link-request.ts";

const url = "https://ajinkyans.com/g/token-made-by-the-server";

function fetcher(answer: () => Promise<Response>) {
  const calls: { path: string; init: RequestInit | undefined }[] = [];
  const fetch = (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return answer();
  };
  return { fetch, calls };
}

const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

describe("family link request", () => {
  it("asks the existing route for the family link, with the member's session and an empty body", async () => {
    const { fetch, calls } = fetcher(reply({ url }));
    assert.deepEqual(await requestFamilyLink("make", fetch), { url });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.path, FAMILY_LINK_PATHS.make);
    assert.equal(calls[0]?.path, "/api/v1/glance");
    assert.equal(calls[0]?.init?.method, "POST");
    assert.equal(calls[0]?.init?.credentials, "include");
    assert.equal(calls[0]?.init?.body, "{}");
  });

  it("asks the admins' own route to replace it", async () => {
    const { fetch, calls } = fetcher(reply({ url }));
    assert.deepEqual(await requestFamilyLink("replace", fetch), { url });
    assert.equal(calls[0]?.path, FAMILY_LINK_PATHS.replace);
    assert.equal(calls[0]?.path, "/api/v1/glance/rotate");
  });

  it("passes on the server's own sentence when it refuses", async () => {
    const { fetch } = fetcher(reply({ error: "Not allowed" }, 403));
    assert.deepEqual(await requestFamilyLink("replace", fetch), { error: "Not allowed" });
  });

  it("says it could not prepare the link for anything else", async () => {
    const answers = [
      reply({}, 200),
      reply({ url: 42 }, 200),
      reply({ error: { html: "<b>" } }, 500),
      async () => new Response("not json", { status: 200 }),
      async () => {
        throw new TypeError("offline");
      },
    ];
    for (const answer of answers) {
      const { fetch } = fetcher(answer);
      assert.deepEqual(await requestFamilyLink("make", fetch), { error: copy.glance.failed });
    }
  });
});
