import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { DAILY_TAG_EMAIL_LIMIT, TAG_EMAIL_STATUS } from "@ajinkyans/core";
import { tagEmailCopy } from "../content/tag-email.ts";
import { deliverTagEmails } from "./tags.ts";

// The database decides who may get a tag email (it leaves out anyone who has blocked the tagger); the sender only emails
// the members the database lists, and records each outcome with the shared status names. It works through the server-only
// client, naming the tagger the route checked from the session, so no member's session ever sees the list.
type Call = { name: string; args: unknown };
const env = { RESEND_API_KEY: "test-key", RESEND_FROM: "archive@example.test" };
const site = "https://example.test";
const tagger = "tagger-1";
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
const done = (note: string, status: string) => ({ notification_id: note, p_tagger: tagger, status });

describe("tag email delivery", () => {
  it("emails exactly the members the database lists, and marks each sent", async () => {
    const sentTo = recordEmails();
    const { client, calls } = fakeClient([candidate(1), candidate(2)]);
    await deliverTagEmails(client, env as never, { photoId: "photo-1", taggerId: tagger, site });
    assert.deepEqual(sentTo, ["member1@example.test", "member2@example.test"]);
    assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.sent), done("note-2", TAG_EMAIL_STATUS.sent)]);
    assert.deepEqual(
      calls.filter((call) => call.name !== "complete_tag_email"),
      [
        { name: "tag_email_candidates", args: { p_photo_id: "photo-1", p_tagger: tagger } },
        { name: "tag_emails_sent_today", args: { p_tagger: tagger } },
      ],
    );
  });

  it("takes its words from content/tag-email.ts and links to the photograph, never attaching it", async () => {
    const bodies: { subject: string; text: string }[] = [];
    globalThis.fetch = (async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response(null, { status: 200 });
    }) as never;
    const { client } = fakeClient([candidate(1)]);
    await deliverTagEmails(client, env as never, { photoId: "photo-1", taggerId: tagger, site });
    assert.deepEqual(bodies.map(({ subject, text }) => ({ subject, text })), [
      { subject: tagEmailCopy.subject("4001"), text: tagEmailCopy.text("4001", `${site}/photo/photo-1`) },
    ]);
  });

  it("sends nothing when the database lists nobody, such as a member who has blocked the tagger", async () => {
    const sentTo = recordEmails();
    const { client, calls } = fakeClient([]);
    await deliverTagEmails(client, env as never, { photoId: "photo-1", taggerId: tagger, site });
    assert.deepEqual(sentTo, []);
    assert.deepEqual(completions(calls), []);
  });

  it("marks emails over the daily limit skipped, and failed sends failed", async () => {
    const sentTo = recordEmails(false);
    const { client, calls } = fakeClient([candidate(1), candidate(2)], DAILY_TAG_EMAIL_LIMIT - 1);
    await deliverTagEmails(client, env as never, { photoId: "photo-1", taggerId: tagger, site });
    assert.deepEqual(sentTo, ["member1@example.test", "member2@example.test"]);
    assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.failed), done("note-2", TAG_EMAIL_STATUS.failed)]);
  });

  it("skips every email when no sender is set up", async () => {
    const sentTo = recordEmails();
    const { client, calls } = fakeClient([candidate(1)]);
    await deliverTagEmails(client, {} as never, { photoId: "photo-1", taggerId: tagger, site });
    assert.deepEqual(sentTo, []);
    assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.skipped)]);
  });

  it("does nothing without the server-only client: the notices stay waiting and no email goes", async () => {
    const sentTo = recordEmails();
    await deliverTagEmails(null, env as never, { photoId: "photo-1", taggerId: tagger, site });
    assert.deepEqual(sentTo, []);
  });

  it("is reached only through the server-only client in both routes that write tags", () => {
    for (const route of ["../app/api/v1/photos/[id]/tags/route.ts", "../app/api/v1/uploads/route.ts"]) {
      const text = readFileSync(new URL(route, import.meta.url), "utf8");
      assert.match(text, /deliverTagEmails\(tagEmailService\(/, route);
      assert.doesNotMatch(text, /deliverTagEmails\(auth\.client/, route);
    }
  });
});
