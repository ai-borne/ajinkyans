import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { withDiagnostics } from "./diagnostics-server.ts";
import { loginClearanceValid, signLoginClearance, verifyTurnstile } from "./turnstile.ts";

describe("Turnstile", () => {
  it("accepts a fresh login clearance and rejects a tampered one", async () => {
    const secret = "test-secret";
    const clearance = await signLoginClearance(secret);
    assert.equal(await loginClearanceValid(clearance, secret), true);
    assert.equal(await loginClearanceValid(`${clearance}x`, secret), false);
    assert.equal(await loginClearanceValid(undefined, secret), false);
  });

  it("requires the siteverify action and hostname to match", async () => {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Response.json({ success: true, action: "upload", hostname: "ajinkyans.com" });
    }) as typeof fetch;
    try {
      const allowed = await verifyTurnstile({
        token: "token",
        action: "upload",
        secret: "secret",
        hostnames: "ajinkyans.com,www.ajinkyans.com",
        remoteIp: "203.0.113.5",
      });
      const wrongAction = await verifyTurnstile({
        token: "token",
        action: "login",
        secret: "secret",
        hostnames: "ajinkyans.com",
        remoteIp: null,
      });
      assert.equal(allowed, true);
      assert.equal(wrongAction, false);
      assert.equal(calls.length, 2);
    } finally {
      globalThis.fetch = original;
    }

    assert.equal(
      await verifyTurnstile({ token: "", action: "login", secret: "secret", hostnames: "ajinkyans.com", remoteIp: null }),
      false,
    );
  });

  it("reports a check that Cloudflare did not answer, but not a visitor who did not pass it", async () => {
    const original = globalThis.fetch;
    const sent: DiagnosticEvent[] = [];
    const kept: Promise<unknown>[] = [];
    const world = { relay: { send: async (event: DiagnosticEvent) => void sent.push(event) }, limiter: { limit: async () => ({ success: true }) }, keepGoing: (work: Promise<unknown>) => void kept.push(work), release: "local" };
    const check = (action: string) =>
      withDiagnostics(async () => {
        assert.equal(await verifyTurnstile({ token: "token", action, secret: "secret", hostnames: "ajinkyans.com", remoteIp: null }), false);
        return new Response();
      }, world)(new Request("https://ajinkyans.com/api/v1/auth/turnstile"));
    try {
      globalThis.fetch = async () => Response.json({ success: false });
      await check("login");
      globalThis.fetch = async () => new Response(null, { status: 502 });
      await check("login");
      globalThis.fetch = () => Promise.reject(new TypeError("Load failed"));
      await check("upload");
    } finally {
      globalThis.fetch = original;
    }
    await Promise.all(kept);
    assert.deepEqual(sent.map(({ tags }) => tags), [
      { area: "signIn", side: "server", step: "botCheck", status: 502 },
      { area: "upload", side: "server", step: "botCheck" },
    ]);
  });
});
