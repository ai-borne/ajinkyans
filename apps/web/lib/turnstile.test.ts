import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
});
