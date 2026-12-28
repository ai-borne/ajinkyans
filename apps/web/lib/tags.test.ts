import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { DAILY_TAG_EMAIL_LIMIT, MAX_TAGS_PER_PHOTO, TAG_EMAIL_STATUS } from "@ajinkyans/core";
import { tagEmailSender } from "../content/tag-email.ts";
import { deliverTagEmails } from "./tags.ts";

// The database decides who may get a tag email (it leaves out anyone who has blocked the tagger); the sender only emails
// the members the database lists, and records each outcome with the shared status names. It works through the server-only
// client, naming the tagger the route checked from the session, so no member's session ever sees the list.
type Call = { name: string; args: unknown };
type Email = { from: string; to: string; subject: string; text: string };
const env = { RESEND_API_KEY: "test-key", RESEND_FROM: "archive@example.test" };
const site = "https://example.test";
const tagger = "tagger-1";
// The tagger's own session, which may read their own profile. `asked` counts how often it was.
function session(username: string | null = "Anil") {
  const asked: string[] = [];
  const answer = { maybeSingle: async () => ({ data: username === null ? null : { username }, error: null }) };
  const client = { from: (table: string) => ({ select: (columns: string) => ({ eq: (column: string, id: string) => (asked.push(`${table}.${columns} ${column}=${id}`), answer) }) }) };
  return { tagger: { client: client as never, userId: tagger }, asked };
}
const job = { photoId: "photo-1", tagger: session().tagger, site };
const candidate = (n: number) => ({
  notification_id: `note-${n}`,
  to_email: `member${n}@example.test`,
  school_number: String(4000 + n),
  photo_id: "photo-1",
});
const candidates = (count: number) => Array.from({ length: count }, (_, index) => candidate(index + 1));

function fakeClient(listed: ReturnType<typeof candidate>[], sentToday: number | null = 0) {
  const calls: Call[] = [];
  const answers: Record<string, unknown> = { tag_email_candidates: listed, tag_emails_sent_today: sentToday };
  const client = {
    rpc: async (name: string, args?: unknown) => {
      calls.push({ name, args });
      return { data: answers[name] ?? null, error: null };
    },
  };
  return { client: client as never, calls };
}

const realFetch = globalThis.fetch;
// Stands in for the email service. Each entry is one request to it, with the emails that request carried.
function recordRequests(answer: () => Response = () => new Response(null, { status: 200 })) {
  const requests: { url: string; emails: Email[] }[] = [];
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    requests.push({ url, emails: JSON.parse(init.body) as Email[] });
    return answer();
  }) as never;
  return requests;
}
afterEach(() => {
  globalThis.fetch = realFetch;
});

const completions = (calls: Call[]) => calls.filter((call) => call.name === "complete_tag_email").map((call) => call.args);
const done = (note: string, status: string) => ({ notification_id: note, p_tagger: tagger, status });

describe("tag email delivery", () => {
  it("emails exactly the members the database lists, each their own email, and marks each sent", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient(candidates(2));
    await deliverTagEmails(client, env as never, job);
    assert.deepEqual(requests.flatMap((request) => request.emails.map((email) => email.to)), ["member1@example.test", "member2@example.test"]);
    assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.sent), done("note-2", TAG_EMAIL_STATUS.sent)]);
    assert.deepEqual(
      calls.filter((call) => call.name !== "complete_tag_email"),
      [
        { name: "tag_email_candidates", args: { p_photo_id: "photo-1", p_tagger: tagger } },
        { name: "tag_emails_sent_today", args: { p_tagger: tagger } },
      ],
    );
  });

  it("sends a full photograph's emails in one request, so 20 tags stay within a Worker's 50 subrequests", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient(candidates(MAX_TAGS_PER_PHOTO));
    await deliverTagEmails(client, env as never, job);
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.url, tagEmailSender.endpoint);
    assert.equal(requests[0]!.emails.length, MAX_TAGS_PER_PHOTO);
    assert.ok(requests[0]!.emails.every((email) => typeof email.to === "string"), "nobody sees another member's address");
    assert.equal(requests.length + calls.length, MAX_TAGS_PER_PHOTO + 3);
  });

  async function emailFrom(username: string | null) {
    const requests = recordRequests();
    const { tagger: from, asked } = session(username);
    await deliverTagEmails(fakeClient([candidate(1)]).client, env as never, { ...job, tagger: from });
    return { email: requests[0]!.emails[0]!, asked };
  }

  it("names the tagger and speaks to the member, in the words Sunil approved, and links to the photograph without attaching it", async () => {
    const { email, asked } = await emailFrom("Anil");
    assert.deepEqual(email, {
      from: env.RESEND_FROM,
      to: "member1@example.test",
      subject: "Anil tagged you in a photograph on Ajinkyans",
      text: `Anil tagged you in a photograph on Ajinkyans.\n\nSign in to view it: ${site}/photo/photo-1\n\nThe photograph is not attached.`,
    });
    assert.deepEqual(asked, [`profiles.username id=${tagger}`]);
  });

  it("still goes, from a member, when the tagger's name cannot be read", async () => {
    assert.equal((await emailFrom(null)).email.subject, "A member tagged you in a photograph on Ajinkyans");
  });

  it("never carries a name an email app would turn into a link, since anybody may call themselves one", async () => {
    for (const [name, shown] of [["free-prizes.com", "free-prizes. com"], ["www.a.co", "www. a. co"], ["10.0.0.1", "10. 0. 0. 1"], ["Dr. S.Patil Jr.", "Dr. S. Patil Jr."]] as const) {
      const { subject, text } = (await emailFrom(name)).email;
      assert.ok(subject.startsWith(`${shown} tagged you`), subject);
      assert.ok(text.startsWith(`${shown} tagged you`), text);
    }
  });

  it("does not read the tagger's name when nobody is emailed", async () => {
    recordRequests();
    const { tagger: from, asked } = session();
    await deliverTagEmails(fakeClient([]).client, env as never, { ...job, tagger: from });
    await deliverTagEmails(fakeClient(candidates(1), DAILY_TAG_EMAIL_LIMIT).client, env as never, { ...job, tagger: from });
    assert.deepEqual(asked, []);
  });

  it("sends nothing when the database lists nobody, such as a member who has blocked the tagger", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient([]);
    await deliverTagEmails(client, env as never, job);
    assert.deepEqual(requests, []);
    assert.deepEqual(completions(calls), []);
  });

  it("marks every email of a refused request, or one that never arrived, failed", async () => {
    const answers = [() => new Response(null, { status: 500 }), () => { throw new Error("offline"); }];
    for (const answer of answers) {
      recordRequests(answer);
      const { client, calls } = fakeClient(candidates(2));
      await deliverTagEmails(client, env as never, job);
      assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.failed), done("note-2", TAG_EMAIL_STATUS.failed)]);
    }
  });

  it("sends only as many as the day still allows, and marks the rest skipped", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient(candidates(3), DAILY_TAG_EMAIL_LIMIT - 1);
    await deliverTagEmails(client, env as never, job);
    assert.deepEqual(requests.map((request) => request.emails.length), [1]);
    assert.deepEqual(
      completions(calls).map((args) => (args as { status: string }).status),
      [TAG_EMAIL_STATUS.sent, TAG_EMAIL_STATUS.skipped, TAG_EMAIL_STATUS.skipped],
    );
  });

  it("asks the email service nothing when the day's limit is already used or passed", async () => {
    for (const sentToday of [DAILY_TAG_EMAIL_LIMIT, DAILY_TAG_EMAIL_LIMIT + 5]) {
      const requests = recordRequests();
      const { client, calls } = fakeClient(candidates(2), sentToday);
      await deliverTagEmails(client, env as never, job);
      assert.deepEqual(requests, []);
      assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.skipped), done("note-2", TAG_EMAIL_STATUS.skipped)]);
    }
  });

  it("skips a member with no address without using up the day's limit", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient([{ ...candidate(1), to_email: "" }, candidate(2)], DAILY_TAG_EMAIL_LIMIT - 1);
    await deliverTagEmails(client, env as never, job);
    assert.deepEqual(requests[0]!.emails.map((email) => email.to), ["member2@example.test"]);
    assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.skipped), done("note-2", TAG_EMAIL_STATUS.sent)]);
  });

  it("skips every email when no sender is set up", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient([candidate(1)]);
    await deliverTagEmails(client, {} as never, job);
    assert.deepEqual(requests, []);
    assert.deepEqual(completions(calls), [done("note-1", TAG_EMAIL_STATUS.skipped)]);
  });

  it("does nothing without the server-only client: the notices stay waiting and no email goes", async () => {
    const requests = recordRequests();
    await deliverTagEmails(null, env as never, job);
    assert.deepEqual(requests, []);
  });

  it("is reached only through the server-only client in both routes that write tags", () => {
    for (const route of ["../app/api/v1/photos/[id]/tags/route.ts", "../app/api/v1/uploads/route.ts"]) {
      const text = readFileSync(new URL(route, import.meta.url), "utf8");
      assert.match(text, /deliverTagEmails\(tagEmailService\(/, route);
      assert.doesNotMatch(text, /deliverTagEmails\(auth\.client/, route);
    }
  });
});
