import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BOT_CHECK_TOKEN_MAX } from "@ajinkyans/core";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { fakeMember } from "../screen-test/fake-service.ts";
import { apiErrors } from "../content/api.ts";
import { withDiagnostics } from "./diagnostics-server.ts";
import { verifyTurnstile } from "./turnstile.ts";
import { passUploadCheck, type UploadCheckWorld } from "./upload-check.ts";

// The check a member passes to go on adding photographs. Cloudflare's own check of the token is the real one, over a made-up answer.
const member = "00000000-0000-4000-8000-00000000a001";
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Case = { signedIn?: boolean; status?: string; vouching?: boolean; cloudflare?: Record<string, unknown> | number; body?: unknown; startFails?: string };

async function pass({ signedIn = true, status = "vouched", vouching = true, cloudflare = {}, body = { token: "token" }, startFails }: Case = {}) {
  const asked: string[] = [];
  const started: string[] = [];
  const reports: DiagnosticEvent[] = [];
  const kept: Promise<unknown>[] = [];
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    asked.push(String(init.body));
    if (typeof cloudflare === "number") return new Response(null, { status: cloudflare });
    return Response.json({ success: true, action: "upload", hostname: "ajinkyans.com", ...cloudflare });
  }) as typeof fetch;
  const world: UploadCheckWorld = {
    session: async () => (signedIn ? { client: fakeMember({ status, role: "alumnus" }, vouching).client, userId: member } : { error: Response.json({ error: "sign in" }, { status: 401 }) }),
    human: (token) => verifyTurnstile({ token, action: "upload", secret: "secret", hostnames: "ajinkyans.com", remoteIp: null }),
    startAgain: async (id) => {
      started.push(id);
      return { error: startFails ? { code: startFails } : null };
    },
  };
  const request = new Request("https://ajinkyans.com/api/v1/uploads/check", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  const relay = { send: async (event: DiagnosticEvent) => void reports.push(event) };
  const response = await withDiagnostics((asking) => passUploadCheck(asking, world), {
    relay, limiter: { limit: async () => ({ success: true }) }, keepGoing: (work) => void kept.push(work), release: "local",
  })(request);
  await Promise.all(kept);
  return { status: response.status, answer: await response.json(), asked, started, reports };
}

describe("a check that is passed", () => {
  it("starts the count again for the member who is signed in, and for nobody a request could name", async () => {
    const { status, answer, started, reports } = await pass({ body: { token: "token", member: "somebody else" } });
    assert.deepEqual([status, started, reports], [400, [], []]);
    assert.deepEqual(answer, { error: apiErrors.checkNotPassed });
    const plain = await pass();
    assert.deepEqual([plain.status, plain.answer, plain.started, plain.reports], [200, { ok: true }, [member], []]);
  });
});

describe("a check that is not passed", () => {
  const nothingStarted = async (given: Case, status: number, error: string) => {
    const made = await pass(given);
    assert.deepEqual([made.status, made.answer, made.started], [status, { error }, []], JSON.stringify(given));
    return made;
  };

  it("lifts nothing when Cloudflare says no, or the token was made for another action or another site", async () => {
    for (const cloudflare of [{ success: false }, { action: "login" }, { action: "vouch" }, { hostname: "elsewhere.example" }]) {
      const { reports } = await nothingStarted({ cloudflare }, 403, apiErrors.checkNotPassed);
      assert.deepEqual(reports.map(({ tags }) => tags), [{ area: "upload", side: "server", step: "botCheck", status: 403 }]);
    }
  });

  it("lifts nothing when Cloudflare does not answer, and that is what is reported", async () => {
    const { reports } = await nothingStarted({ cloudflare: 502 }, 403, apiErrors.checkNotPassed);
    assert.deepEqual(reports.map(({ tags }) => tags), [{ area: "upload", side: "server", step: "botCheck", status: 502 }]);
  });

  it("is refused before Cloudflare is asked when the request holds no token, or one of no possible length", async () => {
    for (const body of ["words", "null", {}, { token: "" }, { token: 7 }, { token: "a".repeat(BOT_CHECK_TOKEN_MAX + 1) }]) {
      assert.equal((await nothingStarted({ body }, 400, apiErrors.checkNotPassed)).asked.length, 0);
    }
  });

  it("is refused before Cloudflare is asked to someone who is not signed in, or not a member yet", async () => {
    const stranger = await pass({ signedIn: false });
    assert.deepEqual([stranger.status, stranger.asked.length, stranger.started.length], [401, 0, 0]);
    assert.equal((await nothingStarted({ status: "pending" }, 403, apiErrors.vouchRequired)).asked.length, 0);
    assert.equal((await pass({ status: "pending", vouching: false })).status, 200);
  });

  it("says that it did not work when the count could not be started again, with the database's code reported and not its words", async () => {
    const { status, answer, reports } = await pass({ startFails: "XX000" });
    assert.deepEqual([status, answer], [503, { error: apiErrors.checkNotPassed }]);
    assert.deepEqual(reports.map(({ tags }) => tags), [{ area: "upload", side: "server", step: "botCheck", code: "XX000" }]);
  });
});
