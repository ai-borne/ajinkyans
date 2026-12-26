import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DIAGNOSTIC_LIMITS, type DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { receiveReport } from "./diagnostics-endpoint.ts";
import { envelopeOf } from "./diagnostics-event.ts";
import { DIAGNOSTICS_PATH } from "./diagnostics-sentry.ts";

const event: DiagnosticEvent = {
  event_id: "a".repeat(32),
  timestamp: 1_790_000_000,
  platform: "javascript",
  level: "error",
  release: "58df1bf",
  tags: { area: "screen", side: "browser" },
  exception: { values: [{ type: "TypeError", value: "Load failed" }] },
};
const good = envelopeOf(event);
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(`https://ajinkyans.com${DIAGNOSTICS_PATH}`, { method: "POST", body, headers: { "sec-fetch-site": "same-origin", ...headers }, duplex: "half" } as RequestInit);

function world({ address = true, all = true } = {}) {
  const sent: DiagnosticEvent[] = [];
  const keys: string[] = [];
  const limiter = (success: boolean) => ({ limit: async ({ key }: { key: string }) => (keys.push(key), { success }) });
  return {
    sent,
    keys,
    options: {
      relay: { send: async (report: DiagnosticEvent) => void sent.push(report) },
      perAddress: limiter(address),
      inAll: limiter(all),
      visitor: async () => "hash-of-the-address",
      keepGoing: () => undefined,
    },
  };
}

describe("the address browsers send their reports to", () => {
  it("is there", () => {
    assert.ok(existsSync(join(import.meta.dirname, "../app", DIAGNOSTICS_PATH, "route.ts")));
  });

  it("passes on a report, and says nothing back", async () => {
    const { options, sent } = world();
    const response = await receiveReport(post(good), options);
    assert.equal(response.status, 204);
    assert.equal(sent[0]?.event_id, event.event_id);
  });

  it("lets nobody pass a report off as the server's own", async () => {
    const { options, sent } = world();
    await receiveReport(post(envelopeOf({ ...event, tags: { area: "server", side: "server" } })), options);
    assert.equal(sent[0]?.tags.side, "browser");
  });

  it("refuses junk", async () => {
    for (const junk of ["", "junk", "{}\n{}\n{}", new Uint8Array([0, 255, 10, 0, 10, 254])]) {
      const { options, sent } = world();
      assert.equal((await receiveReport(post(junk), options)).status, 400);
      assert.deepEqual(sent, []);
    }
  });

  it("refuses a body that is too large, whether or not it says so", async () => {
    const large = `${good}\n${" ".repeat(DIAGNOSTIC_LIMITS.bytes)}`;
    for (const body of [post(large, { "content-length": String(large.length) }), post(new Blob([large]).stream())]) {
      const { options, sent } = world();
      assert.equal((await receiveReport(body, options)).status, 413);
      assert.deepEqual(sent, []);
    }
  });

  it("refuses another site's page, which could otherwise make its visitors use up the month's reports", async () => {
    const { options, sent } = world();
    assert.equal((await receiveReport(post(good, { "sec-fetch-site": "cross-site" }), options)).status, 403);
    assert.deepEqual(sent, []);
  });

  it("refuses more than a few from one address, and more than so many from everybody", async () => {
    for (const limits of [{ address: false }, { all: false }]) {
      const { options, sent } = world(limits);
      assert.equal((await receiveReport(post(good), options)).status, 429);
      assert.deepEqual(sent, []);
    }
  });

  it("refuses them all when they cannot be counted", async () => {
    const { options, sent } = world();
    assert.equal((await receiveReport(post(good), { ...options, perAddress: undefined })).status, 429);
    assert.equal((await receiveReport(post(good), { ...options, visitor: async () => null })).status, 429);
    assert.deepEqual(sent, []);
  });

  it("reads nothing and counts nothing when the reports are switched off", async () => {
    const { options, keys } = world();
    assert.equal((await receiveReport(post("junk"), { ...options, relay: null })).status, 204);
    assert.deepEqual(keys, []);
  });
});
