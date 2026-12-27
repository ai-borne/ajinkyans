import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { envelopeOf } from "./diagnostics-event.ts";
import { liveRelay, readEnvelope, sentryCheckIn, sentryRelay } from "./diagnostics-relay.ts";

const DSN = "https://0123456789abcdef0123456789abcdef@o1.ingest.us.sentry.io/42";
const event: DiagnosticEvent = {
  event_id: "a".repeat(32),
  timestamp: 1_790_000_000,
  platform: "javascript",
  level: "error",
  release: "58df1bf",
  tags: { area: "screen", side: "browser" },
  exception: { values: [{ type: "TypeError", value: "Load failed" }] },
};

describe("reading a report that was sent to us", () => {
  it("gives back the one error in it", () => {
    assert.equal(readEnvelope(envelopeOf(event))?.event_id, event.event_id);
  });

  it("refuses junk, and everything Sentry takes that is not an error", () => {
    const line = JSON.stringify;
    const one = line(event);
    for (const junk of [
      "", "junk", "{}", "{}\n{}", `{}\n${line({ type: "event" })}\nnot json`, "\n\n\n", "null\nnull\nnull",
      `{}\n${line({ type: "attachment" })}\n${one}`,
      `{}\n${line({ type: "replay_recording" })}\n${one}`,
      `{}\n${line({ type: "event" })}\n${one}\n${line({ type: "attachment" })}\nphotograph`,
      `{}\n${line({ type: "event" })}\n${line({ ...event, tags: {} })}`,
    ]) assert.equal(readEnvelope(junk), null, junk.slice(0, 60));
  });
});

describe("passing a report on to Sentry", () => {
  const asked: { url: string; init: RequestInit }[] = [];
  const ask = (async (url: string, init: RequestInit) => (asked.push({ url, init }), new Response())) as unknown as typeof fetch;

  it("goes to the project in our own setting, whatever address the report itself names", async () => {
    await sentryRelay(DSN, ask)?.send(event);
    const [sent] = asked;
    assert.ok(sent?.url.startsWith("https://o1.ingest.us.sentry.io/api/42/envelope/?"));
    assert.equal(asked.length, 1);
    assert.deepEqual(Object.keys(sent.init.headers as object), ["content-type"]);
  });

  // Cloudflare's servers throw at "error", and since a failure to send is passed over, every report would be lost without a word.
  it("follows nobody elsewhere, in the one way Cloudflare's servers know", async () => {
    asked.length = 0;
    await sentryRelay(DSN, ask)?.send(event);
    assert.equal(asked[0]?.init.redirect, "manual");
  });

  it("cleans it once more, so nothing personal leaves whoever sent it", async () => {
    asked.length = 0;
    const forged = { ...event, user: { email: "rahul@example.com" }, exception: { values: [{ type: "Error", value: "Rahul Patil" }] } };
    await sentryRelay(DSN, ask)?.send(forged);
    assert.doesNotMatch(String(asked[0]?.init.body), /rahul/i);
  });

  it("is off with no setting, and with one that is not Sentry's", () => {
    for (const dsn of [undefined, "", " ", "junk", "https://key@evil.example/42", "https://key@sentry.io.evil.example/42", "http://key@o1.ingest.us.sentry.io/42"]) {
      assert.equal(sentryRelay(dsn, ask), null, dsn);
    }
  });

  // The deploy reads the setting from the same file as the development server, so on a person's own computer it is there too.
  it("is off in anything that no deploy made, even with the setting there", () => {
    assert.equal(liveRelay(DSN, "local"), null);
    assert.equal(liveRelay(DSN), null);
    assert.ok(liveRelay(DSN, "58df1bf"));
    assert.equal(liveRelay("", "58df1bf"), null);
  });

  it("never fails the one who asked, with Sentry out of reach", async () => {
    await sentryRelay(DSN, () => Promise.reject(new TypeError("Load failed")))?.send(event);
  });
});

describe("telling Sentry that a timed job ran", () => {
  const job = { name: "a-job", schedule: "23 * * * *" };
  const asked: { url: string; init: RequestInit }[] = [];
  const ask = (async (url: string, init: RequestInit) => (asked.push({ url, init }), new Response())) as unknown as typeof fetch;

  it("goes to the project's own address for that job, with when to expect it next", async () => {
    await sentryCheckIn(DSN, job, ask);
    assert.equal(asked[0]?.url, "https://o1.ingest.us.sentry.io/api/42/cron/a-job/0123456789abcdef0123456789abcdef/");
    const sent = JSON.parse(String(asked[0]?.init.body)) as { status: string; monitor_config: { schedule: unknown } };
    assert.deepEqual([sent.status, sent.monitor_config.schedule], ["ok", { type: "crontab", value: job.schedule }]);
  });

  it("says nothing with the reports switched off or to anybody but Sentry, and a failure to tell is no fault", async () => {
    asked.length = 0;
    for (const dsn of [undefined, "", DSN.replace("sentry.io", "example.com")]) await sentryCheckIn(dsn, job, ask);
    assert.equal(asked.length, 0);
    await sentryCheckIn(DSN, job, (async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch);
  });
});
