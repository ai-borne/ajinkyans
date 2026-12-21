import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { ACCOUNT_DELETE_PATH, DELETE_ACCOUNT_ACTION, requestAccountDeletion } from "./account-delete-request.ts";

type Call = { path: string; init: RequestInit | undefined };

function fetcher(response: Response | Error, calls: Call[]) {
  return async (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    if (response instanceof Error) throw response;
    return response;
  };
}

describe("asking the server to delete the member's account", () => {
  it("posts only the typed school number and the Turnstile token to the one address, as JSON", async () => {
    const calls: Call[] = [];
    const answer = await requestAccountDeletion({ schoolNumber: "1204", turnstileToken: "t" }, fetcher(Response.json({ ok: true }), calls));
    assert.deepEqual(answer, { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.path, ACCOUNT_DELETE_PATH);
    assert.equal(calls[0]?.init?.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { schoolNumber: "1204", turnstileToken: "t" });
  });

  it("passes on the server's sentence when it refuses", async () => {
    const answer = await requestAccountDeletion({ schoolNumber: "1", turnstileToken: "t" }, fetcher(Response.json({ error: "No." }, { status: 409 }), []));
    assert.deepEqual(answer, { error: "No." });
  });

  it("says the account was not deleted when the answer is not ok, unreadable, or the request fails", async () => {
    for (const response of [new Response("x", { status: 500 }), Response.json({ ok: false }), new TypeError("offline")]) {
      assert.deepEqual(await requestAccountDeletion({ schoolNumber: "1", turnstileToken: "t" }, fetcher(response, [])), {
        error: copy.settings.deleteAccount.failed,
      });
    }
  });

  it("names its Turnstile action within Turnstile's rules: lower case, digits, _ or -, at most 32", () => {
    assert.match(DELETE_ACCOUNT_ACTION, /^[a-z0-9_-]{1,32}$/);
  });
});
