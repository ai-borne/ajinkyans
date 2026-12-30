import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { NOTIFICATION_CHOICES_PATH, readChoices, saveChoices } from "./notification-choices-request.ts";

// What the phone asks the server about the member's choices, always with their own session. An answer that is no choice is a failure, never
// a guess: a switch that shows "on" by mistake would be worse than none.
function fetcher(answer: () => Promise<Response>) {
  const calls: { path: string; init: RequestInit | undefined }[] = [];
  return { calls, fetch: (path: string, init?: RequestInit) => (calls.push({ path, init }), answer()) };
}
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
const broken = [reply({}), reply({ tagEmail: "yes" }), reply({ error: "no" }, 503), reply({ tagEmail: true }, 500), async () => new Response("<html>"), async () => { throw new TypeError("offline"); }];

describe("the member's choices", () => {
  it("are read", async () => {
    const { fetch, calls } = fetcher(reply({ tagEmail: false }));
    assert.deepEqual(await readChoices(fetch), { tagEmail: false });
    assert.deepEqual([calls[0]?.path, calls[0]?.init?.method ?? "GET", calls[0]?.init?.credentials], [NOTIFICATION_CHOICES_PATH, "GET", "include"]);
  });

  it("are saved, and the server's answer is what counts", async () => {
    const { fetch, calls } = fetcher(reply({ tagEmail: false }));
    assert.deepEqual(await saveChoices({ tagEmail: false }, fetch), { tagEmail: false });
    assert.equal(calls[0]?.init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { tagEmail: false });
  });

  it("say in the content file's words that they could not be read or saved", async () => {
    for (const answer of broken) {
      await assert.rejects(readChoices(fetcher(answer).fetch), { message: copy.settings.emails.loadFailed });
      await assert.rejects(saveChoices({ tagEmail: true }, fetcher(answer).fetch), { message: copy.settings.emails.saveFailed });
    }
  });
});
