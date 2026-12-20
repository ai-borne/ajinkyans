import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readGlanceRow } from "./glance-row.ts";

// The whole-archive family link Sunil already has lasts until its own end (72 hours after the Phase 11 migration is
// applied). Every reading of its row asks the database for a live one only, so the page, the list and the images all stop
// together; the database's own list (glance_photos) checks the same end.
const now = new Date("2026-12-20T10:00:00.000Z");
const row = { token_hash: "ab".repeat(32), created_by: "11111111-1111-4111-8111-111111111111", rotated_at: null, expires_at: "2026-12-23T10:00:00+00:00" };

function fakeService(answer: { data: unknown; error: unknown }) {
  const asked: unknown[][] = [];
  const chain: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["select", "eq", "gt"]) {
    chain[method] = (...args: unknown[]) => {
      asked.push([method, ...args]);
      return chain;
    };
  }
  chain.maybeSingle = async () => {
    asked.push(["maybeSingle"]);
    return answer;
  };
  const service = {
    from(table: string) {
      asked.push(["from", table]);
      return chain;
    },
  };
  return { service: service as never, asked };
}

describe("reading the whole-archive family link", () => {
  it("asks only for the one row, and only while it has not ended", async () => {
    const { service, asked } = fakeService({ data: row, error: null });
    assert.deepEqual(await readGlanceRow(service, now), row);
    assert.deepEqual(asked, [
      ["from", "archive_glance"],
      ["select", "token_hash, created_by, rotated_at, expires_at"],
      ["eq", "id", 1],
      ["gt", "expires_at", now.toISOString()],
      ["maybeSingle"],
    ]);
  });

  it("is nothing once it has ended (the database finds no live row), or when the database fails", async () => {
    assert.equal(await readGlanceRow(fakeService({ data: null, error: null }).service, now), null);
    assert.equal(await readGlanceRow(fakeService({ data: row, error: { message: "denied" } }).service, now), null);
  });
});
