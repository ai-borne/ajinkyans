import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json } from "./responses.ts";

describe("API responses", () => {
  it("marks every JSON response as private and unindexed", async () => {
    const response = json({ error: "Sign in required" }, 401);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, noimageindex, noarchive");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { error: "Sign in required" });
  });
});
