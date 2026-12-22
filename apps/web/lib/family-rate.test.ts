import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FAMILY_GUESS_LIMIT, FAMILY_GUESS_WINDOW_MS } from "@ajinkyans/core";
import { assessFamilyGuess, recentFamilyFailures } from "./family-rate.ts";

describe("family link guesses", () => {
  it("rejects repeated bad tokens for one client and leaves the token out of the error", () => {
    const token = "raw-family-token-should-not-leak";
    const now = 1_700_000_000_000;
    const client = "client-a";
    const failures = [
      ...Array.from({ length: FAMILY_GUESS_LIMIT }, (_, index) => ({ clientHash: client, at: now - index * 1000 })),
      { clientHash: client, at: now - FAMILY_GUESS_WINDOW_MS - 1 },
      { clientHash: "client-b", at: now },
    ];
    const recent = recentFamilyFailures(failures, client, now);
    assert.equal(recent, FAMILY_GUESS_LIMIT);
    const blocked = assessFamilyGuess({ token, recentFailures: recent, matches: false });
    assert.equal(blocked.ok, false);
    if (blocked.ok) return;
    assert.equal(blocked.status, 429);
    assert.equal(blocked.error.includes(token), false);

    const other = assessFamilyGuess({
      token,
      recentFailures: recentFamilyFailures(failures, "client-b", now),
      matches: false,
    });
    assert.equal(other.ok, false);
    if (other.ok) return;
    assert.equal(other.status, 401);
    assert.equal(other.error.includes(token), false);

    const stillBlocked = assessFamilyGuess({ token, recentFailures: recent, matches: true });
    assert.equal(stillBlocked.ok, false);
    if (stillBlocked.ok) return;
    assert.equal(stillBlocked.error.includes(token), false);
  });
});
