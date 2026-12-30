import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { DB_ERROR_CODES } from "@ajinkyans/core";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { apiErrors } from "../content/api.ts";
import { withDiagnostics } from "./diagnostics-server.ts";
import { REFUSAL } from "./upload-failure.ts";
import { uploadPhoto } from "./upload-photo.ts";
import { memberId, setup, uploadKey, uploadRequest, type Scenario } from "./upload-photo-fixtures.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function send(scenario: Scenario = {}, request = uploadRequest()) {
  const made = setup(scenario);
  globalThis.fetch = made.internet as typeof fetch;
  const response = await uploadPhoto(request, made.world);
  return { ...made, status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const wrote = (log: string[]) => log.some((line) => /^R2 put|POST database\.test\/rest\/v1\/photos$/.test(line));

// How many is the database's to say (packages/core, upload-claims.integration.test.ts). These are what the route does with its answer.
describe("a member who has added a great many", () => {
  it("is counted by the photograph's own key, after its files were looked at and before anything is stored or its post is made", async () => {
    const { claimed, log } = await send();
    assert.deepEqual(claimed, [{ p_upload_key: uploadKey }]);
    const at = (end: string) => log.findIndex((line) => line.includes(end));
    assert.ok(at("/claim_upload") < at("/join_post") && at("/claim_upload") < at("R2 put"), log.join("\n"));
    const broken = await send({}, uploadRequest({ copies: { thumb: null } }));
    assert.equal(broken.claimed.length, 0);
  });

  it("is asked for a check, in words and with the code the phone knows, and nothing is stored", async () => {
    const { status, body, log, joined, stored } = await send({ claimRefuses: DB_ERROR_CODES.uploadCheck });
    assert.deepEqual({ status, body }, { status: 429, body: { error: apiErrors.uploadNeedsCheck, reason: REFUSAL.botCheck } });
    assert.ok(!wrote(log), log.join("\n"));
    assert.deepEqual([joined.length, stored.size], [0, 0]);
  });

  it("is asked for the same when the limit is met only as the photograph is saved, and its files are taken away again", async () => {
    const { status, body, stored } = await send({ insertRefuses: DB_ERROR_CODES.uploadCheck });
    assert.deepEqual([status, body.reason, stored.size], [429, REFUSAL.botCheck, 0]);
  });

  it("is reported, with nothing of whose photographs they are", async () => {
    const sent: DiagnosticEvent[] = [];
    const kept: Promise<unknown>[] = [];
    const reports = { relay: { send: async (event: DiagnosticEvent) => void sent.push(event) }, limiter: { limit: async () => ({ success: true }) }, keepGoing: (work: Promise<unknown>) => void kept.push(work), release: "local" };
    for (const claimRefuses of [DB_ERROR_CODES.uploadCheck, undefined]) {
      const made = setup({ claimRefuses });
      globalThis.fetch = made.internet as typeof fetch;
      await withDiagnostics((request) => uploadPhoto(request, made.world), reports)(uploadRequest());
    }
    await Promise.all(kept);
    assert.deepEqual(sent.map(({ tags }) => tags), [{ area: "upload", side: "server", step: "limit", status: 429 }]);
    assert.ok(!JSON.stringify(sent).includes(memberId) && !JSON.stringify(sent).includes(uploadKey));
  });

  it("is told so when their account is being deleted, and nothing is stored or left behind, at whichever step the database says it", async () => {
    for (const scenario of [{ claimRefuses: DB_ERROR_CODES.leaving }, { insertRefuses: DB_ERROR_CODES.leaving }]) {
      const { status, body, stored } = await send(scenario);
      assert.deepEqual([status, body, stored.size], [409, { error: apiErrors.accountLeaving, reason: REFUSAL.leaving }, 0]);
    }
  });

  it("is let through by nothing but the database's yes: no answer to the question stores nothing, and the phone tries again", async () => {
    for (const claimRefuses of ["PGRST202", "XX000"]) {
      const { status, body, stored } = await send({ claimRefuses });
      assert.deepEqual([status, body, stored.size], [503, { error: apiErrors.saveFailed }, 0]);
    }
  });

  it("is not counted again for a photograph that is already saved", async () => {
    assert.equal((await send({ saved: true })).claimed.length, 0);
  });
});
