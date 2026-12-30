import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { MAX_TAGS_PER_PHOTO } from "@ajinkyans/core";
import { tagEmailSender } from "../content/tag-email.ts";
import { settingsPage } from "./settings-sections.ts";
import { deliverTagEmails } from "./tags.ts";

// The database decides which tag emails go, and has marked and counted them by the time it hands them over (claim_tag_emails). The sender
// sends exactly those and says which did not go. It works through the server-only client, so no member's session ever sees the list.
type Call = { name: string; args: unknown };
type Email = { from: string; to: string; subject: string; text: string };
const env = { RESEND_API_KEY: "test-key", RESEND_FROM: "archive@example.test" };
const site = "https://example.test";
const job = { photoId: "photo-1", site };
const claimed = (n: number, tagger_name = "Anil") => ({ notification_id: `note-${n}`, to_email: `member${n}@example.test`, tagger_name });
const some = (count: number) => Array.from({ length: count }, (_, index) => claimed(index + 1));

function fakeClient(answer: { data?: unknown; error?: unknown } | Error) {
  const calls: Call[] = [];
  const client = {
    rpc: async (name: string, args?: unknown) => {
      calls.push({ name, args });
      if (name !== "claim_tag_emails") return { data: null, error: null };
      if (answer instanceof Error) throw answer;
      return { data: answer.data ?? null, error: answer.error ?? null };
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
const claim = { name: "claim_tag_emails", args: { p_photo_id: "photo-1" } };

describe("tag email delivery", () => {
  it("sends exactly what the database hands over, each member their own email, and asks nothing more", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient({ data: some(2) });
    await deliverTagEmails(client, env as never, job);
    assert.deepEqual(requests.flatMap((request) => request.emails.map((email) => email.to)), ["member1@example.test", "member2@example.test"]);
    assert.deepEqual(calls, [claim]);
  });

  it("sends a full photograph's emails in one request, so 20 tags stay within a Worker's 50 subrequests", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient({ data: some(MAX_TAGS_PER_PHOTO) });
    await deliverTagEmails(client, env as never, job);
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.url, tagEmailSender.endpoint);
    assert.equal(requests[0]!.emails.length, MAX_TAGS_PER_PHOTO);
    assert.ok(requests[0]!.emails.every((email) => typeof email.to === "string"), "nobody sees another member's address");
    assert.equal(requests.length + calls.length, 2);
  });

  async function emailFrom(name: string) {
    const requests = recordRequests();
    await deliverTagEmails(fakeClient({ data: [claimed(1, name)] }).client, env as never, job);
    return requests[0]!.emails[0]!;
  }

  it("names the tagger, links to the photograph without attaching it, and says where to switch these emails off, in the words Sunil approved", async () => {
    assert.deepEqual(await emailFrom("Anil"), {
      from: env.RESEND_FROM,
      to: "member1@example.test",
      subject: "Anil tagged you in a photograph on Ajinkyans",
      text: `Anil tagged you in a photograph on Ajinkyans.\n\nSign in to view it: ${site}/photo/photo-1\n\nThe photograph is not attached.\n\nTo stop these emails, switch them off here: ${site}/settings/emails`,
    });
    assert.ok(settingsPage("emails"), "the link opens a page that is there");
  });

  it("never carries a name an email app would turn into a link, since anybody may call themselves one", async () => {
    for (const [name, shown] of [["free-prizes.com", "free-prizes. com"], ["www.a.co", "www. a. co"], ["10.0.0.1", "10. 0. 0. 1"], ["Dr. S.Patil Jr.", "Dr. S. Patil Jr."]] as const) {
      const { subject, text } = await emailFrom(name);
      assert.ok(subject.startsWith(`${shown} tagged you`), subject);
      assert.ok(text.startsWith(`${shown} tagged you`), text);
    }
  });

  it("names each tagger in their own email", async () => {
    const requests = recordRequests();
    await deliverTagEmails(fakeClient({ data: [claimed(1, "Anil"), claimed(2, "Mira")] }).client, env as never, job);
    assert.deepEqual(requests[0]!.emails.map(({ subject }) => subject.split(" ")[0]), ["Anil", "Mira"]);
  });

  it("sends nothing when the database hands over nothing: too many today, switched off, blocked, or a photograph not to be seen", async () => {
    const requests = recordRequests();
    await deliverTagEmails(fakeClient({ data: [] }).client, env as never, job);
    assert.deepEqual(requests, []);
  });

  it("sends nothing when the database cannot answer, and does not take the photograph down with it", async () => {
    const requests = recordRequests();
    for (const answer of [{ error: { code: "57014", message: "timeout" } }, { data: null }, { error: { code: "42P01", message: "no count" }, data: some(2) }, new TypeError("offline")]) {
      await deliverTagEmails(fakeClient(answer).client, env as never, job);
    }
    assert.deepEqual(requests, []);
  });

  it("notes every email of a refused request, or one that never arrived, as failed, and does not try again", async () => {
    const answers = [() => new Response(null, { status: 500 }), () => { throw new Error("offline"); }];
    for (const answer of answers) {
      const requests = recordRequests(answer);
      const { client, calls } = fakeClient({ data: some(2) });
      await deliverTagEmails(client, env as never, job);
      assert.equal(requests.length, 1);
      assert.deepEqual(calls, [claim, { name: "tag_emails_failed", args: { p_ids: ["note-1", "note-2"] } }]);
    }
  });

  it("claims nothing when no sender is set up, or without the server-only client: the tags stay waiting", async () => {
    const requests = recordRequests();
    const { client, calls } = fakeClient({ data: some(1) });
    for (const missing of [{}, { RESEND_API_KEY: "test-key" }, { RESEND_FROM: "archive@example.test" }]) await deliverTagEmails(client, missing as never, job);
    await deliverTagEmails(null, env as never, job);
    assert.deepEqual([requests, calls], [[], []]);
  });

  it("is reached only through the server-only client, in every route that can make a tag email due", () => {
    for (const route of ["photos/[id]/tags", "uploads", "photos/[id]/allow"]) {
      const text = readFileSync(new URL(`../app/api/v1/${route}/route.ts`, import.meta.url), "utf8");
      assert.match(text, /deliverTagEmails\(tagEmailService\(/, route);
      assert.doesNotMatch(text, /deliverTagEmails\(auth\.client/, route);
    }
  });
});
