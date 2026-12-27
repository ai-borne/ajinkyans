import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { ACCOUNT_DELETE_PATH, APPLE_OFF_PATH, DELETE_ACCOUNT_ACTION, requestAccountDeletion, requestAppleOff } from "./account-delete-request.ts";

const input = { schoolNumber: "1204", turnstileToken: "t" };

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
    const answer = await requestAccountDeletion(input, { fetcher: fetcher(Response.json({ ok: true }), calls) });
    assert.deepEqual(answer, { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.path, ACCOUNT_DELETE_PATH);
    assert.equal(calls[0]?.init?.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { schoolNumber: "1204", turnstileToken: "t" });
  });

  it("says when Apple's sign-in is still to be switched off, and sends that a member cannot only when they said so", async () => {
    const refused = Response.json({ error: "Apple first.", needs: "apple" }, { status: 409 });
    assert.deepEqual(await requestAccountDeletion(input, { fetcher: fetcher(refused, []) }), { error: "Apple first.", appleFirst: true });
    const calls: Call[] = [];
    await requestAccountDeletion({ ...input, withoutApple: true }, { fetcher: fetcher(Response.json({ ok: true }), calls) });
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { schoolNumber: "1204", turnstileToken: "t", withoutApple: true });
  });

  it("asks the server for Apple's address, and has one sentence for whatever goes wrong", async () => {
    const calls: Call[] = [];
    assert.deepEqual(await requestAppleOff(fetcher(Response.json({ address: "https://appleid.apple.com/x" }), calls)), { address: "https://appleid.apple.com/x" });
    assert.deepEqual([calls[0]?.path, calls[0]?.init?.method], [APPLE_OFF_PATH, "POST"]);
    for (const bad of [new Error("offline"), Response.json({ error: "x" }, { status: 503 }), Response.json({}), new Response("not json")]) {
      assert.deepEqual(await requestAppleOff(fetcher(bad, [])), { error: copy.settings.deleteAccount.apple.unavailable });
    }
  });

  it("passes on the server's sentence when it refuses", async () => {
    const answer = await requestAccountDeletion(input, { fetcher: fetcher(Response.json({ error: "No." }, { status: 409 }), []) });
    assert.deepEqual(answer, { error: "No." });
  });

  it("says the account was not deleted when the answer is not ok, unreadable, or the request fails", async () => {
    for (const response of [new Response("x", { status: 500 }), Response.json({ ok: false }), new TypeError("offline")]) {
      assert.deepEqual(await requestAccountDeletion(input, { fetcher: fetcher(response, []) }), {
        error: copy.settings.deleteAccount.failed,
      });
    }
  });

  it("follows the server's rounds: sends the token it was given and the number, never Turnstile's again, and says what is left", async () => {
    const calls: Call[] = [];
    const answers = [
      Response.json({ progress: "p1", remaining: 9 }, { status: 202 }),
      Response.json({ progress: "p2", remaining: 5 }, { status: 202 }),
      Response.json({ ok: true }),
    ];
    const left: number[] = [];
    const answer = await requestAccountDeletion(input, {
      fetcher: async (path, init) => {
        calls.push({ path, init });
        return answers.shift()!;
      },
      onProgress: (remaining) => left.push(remaining),
    });
    assert.deepEqual(answer, { ok: true });
    assert.deepEqual(left, [9, 5]);
    assert.deepEqual(
      calls.map((call) => JSON.parse(String(call.init?.body))),
      [input, { schoolNumber: "1204", progress: "p1" }, { schoolNumber: "1204", progress: "p2" }],
    );
    assert.ok(calls.every((call) => call.path === ACCOUNT_DELETE_PATH));
  });

  it("says it stopped part-way when a later round fails without a sentence, or the rounds stop going down", async () => {
    const round = (remaining: number, progress = "p") => Response.json({ progress, remaining }, { status: 202 });
    for (const later of [[new TypeError("offline")], [new Response("x", { status: 500 })], [round(5), round(5), round(5)]]) {
      const answers: (Response | Error)[] = [round(5), ...later];
      const answer = await requestAccountDeletion(input, {
        fetcher: async () => {
          const next = answers.shift() ?? round(5);
          if (next instanceof Error) throw next;
          return next;
        },
      });
      assert.deepEqual(answer, { error: copy.settings.deleteAccount.stopped });
    }
  });

  it("passes on the server's sentence from a later round, and treats a 202 without a token as a failure", async () => {
    const answers = [Response.json({ progress: "p", remaining: 3 }, { status: 202 }), Response.json({ error: "Kept." }, { status: 502 })];
    assert.deepEqual(await requestAccountDeletion(input, { fetcher: async () => answers.shift()! }), { error: "Kept." });
    const bare = await requestAccountDeletion(input, { fetcher: async () => Response.json({ remaining: 3 }, { status: 202 }) });
    assert.deepEqual(bare, { error: copy.settings.deleteAccount.failed });
  });

  it("names its Turnstile action within Turnstile's rules: lower case, digits, _ or -, at most 32", () => {
    assert.match(DELETE_ACCOUNT_ACTION, /^[a-z0-9_-]{1,32}$/);
  });
});
