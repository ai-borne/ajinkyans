import { describe, expect, it } from "vitest";
import { blockMember, fetchBlockedMembers, unblockMember } from "./blocks";
import { fakeCoreClient as fake, plainFailures } from "./fake-core-client";

const member = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e07";

describe("blockMember", () => {
  it("sends only the blocked member's id, and leaves a block that is already there as it is", async () => {
    const database = fake({});
    expect(await blockMember(database.client, member)).toEqual({ ok: true });
    expect(database.asked).toEqual([
      ["from", "member_blocks"],
      ["upsert", { blocked_id: member }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true }],
    ]);
  });

  it("has failed when the database refuses or the call throws", async () => {
    for (const answer of plainFailures) expect(await blockMember(fake(answer).client, member)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("unblockMember", () => {
  it("removes by the blocked member's id only; the row rules keep it to the member's own block", async () => {
    const database = fake({});
    expect(await unblockMember(database.client, member)).toEqual({ ok: true });
    expect(database.asked).toEqual([["from", "member_blocks"], ["delete"], ["eq", "blocked_id", member]]);
  });

  it("has failed when the database refuses or the call throws", async () => {
    for (const answer of plainFailures) expect(await unblockMember(fake(answer).client, member)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("fetchBlockedMembers", () => {
  it("reads the member's own blocks, newest first, named for the screen", async () => {
    const database = fake({ data: [{ blocked_id: member, created_at: "2026-12-19T10:00:00Z" }] });
    expect(await fetchBlockedMembers(database.client)).toEqual({
      ok: true,
      blocked: [{ memberId: member, blockedAt: "2026-12-19T10:00:00Z" }],
    });
    expect(database.asked).toEqual([
      ["from", "member_blocks"],
      ["select", "blocked_id, created_at"],
      ["order", "created_at", { ascending: false }],
    ]);
  });

  it("has failed when the database refuses, answers with something odd, or the call throws", async () => {
    for (const answer of [...plainFailures, { data: null }, { data: "odd" }]) {
      expect(await fetchBlockedMembers(fake(answer).client)).toEqual({ ok: false, reason: "failed" });
    }
  });
});
