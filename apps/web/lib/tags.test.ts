import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { DAILY_TAG_EMAIL_LIMIT, TAG_EMAIL_STATUS } from "@ajinkyans/core";
import { deliverTagEmails } from "./tags.ts";

// The database decides who may get a tag email (it leaves out anyone who has blocked the tagger); the sender only emails
// the members the database lists, and records each outcome with the shared status names.
type Call = { name: string; args: unknown };
const env = { RESEND_API_KEY: "test-key", RESEND_FROM: "archive@example.test" };
const site = "https://example.test";
const candidate = (n: number) => ({
  notification_id: `note-${n}`,
  to_email: `member${n}@example.test`,
  school_number: String(4000 + n),
  photo_id: "photo-1",
});

function fakeClient(candidates: ReturnType<typeof candidate>[], sentToday = 0) {
  const calls: Call[] = [];
  const answers: Record<string, unknown> = { tag_email_candidates: candidates, tag_emails_sent_today: sentToday };
  const client = {
    rpc: async (name: string, args?: unknown) => {
      calls.push({ name, args });
      return { data: answers[name] ?? null, error: null };
    },
  };
  return { client: client as never, calls };
}

const realFetch = globalThis.fetch;
function recordEmails(ok = true) {
  const sentTo: string[] = [];
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    sentTo.push(JSON.parse(init.body).to);
    return new Response(null, { status: ok ? 200 : 500 });
  }) as never;
  return sentTo;
}
afterEach(() => {
  globalThis.fetch = realFetch;
});

const completions = (calls: Call[]) => calls.filter((call) => call.name === "complete_tag_email").map((call) => call.args);

describe("tag email delivery", () => {
  it("emails exactly the members the database lists, and marks each sent", async () => {
    const sentTo = recordEmails();
    const { client, calls } = fakeClient([candidate(1), candidate(2)]);
    await deliverTagEmails(client, env as never, "photo-1", site);
    assert.deepEqual(sentTo, ["member1@example.test", "member2@example.test"]);
    assert.deepEqual(completions(calls), [
      { notification_id: "note-1", status: TAG_EMAIL_STATUS.sent },
      { notification_id: "note-2", status: TAG_EMAIL_STATUS.sent },
    ]);
  });

  it("sends nothing when the database lists nobody, such as a member who has blocked the tagger", async () => {
    const sentTo = recordEmails();
    const { client, calls } = fakeClient([]);
    await deliverTagEmails(client, env as never, "photo-1", site);
    assert.deepEqual(sentTo, []);
    assert.deepEqual(completions(calls), []);
  });

  it("marks emails over the daily limit skipped, and failed sends failed", async () => {
    const sentTo = recordEmails(false);
    const { client, calls } = fakeClient([candidate(1), candidate(2)], DAILY_TAG_EMAIL_LIMIT - 1);
    await deliverTagEmails(client, env as never, "photo-1", site);
    assert.deepEqual(sentTo, ["member1@example.test", "member2@example.test"]);
    assert.deepEqual(completions(calls), [
      { notification_id: "note-1", status: TAG_EMAIL_STATUS.failed },
      { notification_id: "note-2", status: TAG_EMAIL_STATUS.failed },
    ]);
  });

  it("skips every email when no sender is set up", async () => {
    const sentTo = recordEmails();
    const { client, calls } = fakeClient([candidate(1)]);
    await deliverTagEmails(client, {} as never, "photo-1", site);
    assert.deepEqual(sentTo, []);
    assert.deepEqual(completions(calls), [{ notification_id: "note-1", status: TAG_EMAIL_STATUS.skipped }]);
  });
});
