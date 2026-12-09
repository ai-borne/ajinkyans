import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GLANCE_GUESS_LIMIT, GLANCE_GUESS_WINDOW_MS } from "@ajinkyans/core";
import { assessGlanceGuess, glanceRedirectNotice, recentGlanceFailures } from "./glance-rate.ts";

describe("glance guesses", () => {
  it("rejects repeated bad tokens for one client and leaves the token out of the error", () => {
    const token = "raw-glance-token-should-not-leak";
    const now = 1_700_000_000_000;
    const client = "client-a";
    const failures = [
      ...Array.from({ length: GLANCE_GUESS_LIMIT }, (_, index) => ({ clientHash: client, at: now - index * 1000 })),
      { clientHash: client, at: now - GLANCE_GUESS_WINDOW_MS - 1 },
      { clientHash: "client-b", at: now },
    ];
    const recent = recentGlanceFailures(failures, client, now);
    assert.equal(recent, GLANCE_GUESS_LIMIT);
    const blocked = assessGlanceGuess({ token, recentFailures: recent, matches: false });
    assert.equal(blocked.ok, false);
    if (blocked.ok) return;
    assert.equal(blocked.status, 429);
    assert.equal(blocked.error.includes(token), false);

    const other = assessGlanceGuess({
      token,
      recentFailures: recentGlanceFailures(failures, "client-b", now),
      matches: false,
    });
    assert.equal(other.ok, false);
    if (other.ok) return;
    assert.equal(other.status, 401);
    assert.equal(other.error.includes(token), false);

    const stillBlocked = assessGlanceGuess({ token, recentFailures: recent, matches: true });
    assert.equal(stillBlocked.ok, false);
    if (stillBlocked.ok) return;
    assert.equal(stillBlocked.error.includes(token), false);
  });

  it("sends a rejected token to a notice and keeps the token out of it", () => {
    const token = "raw-glance-token-should-not-leak";
    assert.equal(glanceRedirectNotice({ ok: true }), null);
    const replaced = glanceRedirectNotice({ ok: false, status: 401, error: "That link is not current." });
    const limited = glanceRedirectNotice({ ok: false, status: 429, error: "Too many attempts." });
    assert.equal(replaced, "replaced");
    assert.equal(limited, "limited");
    assert.equal(String(replaced).includes(token), false);
    assert.equal(String(limited).includes(token), false);
  });
});
