import { describe, expect, it } from "vitest";
import { BLOCKED_MAX_PAGES, BLOCKED_PAGE_SIZE, blockMember, fetchBlockedMembers, unblockMember } from "./blocks";
import type { CoreClient } from "./queries";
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
  const first = { member_id: member, blocked_at: "2026-12-19T10:00:00Z", username: "Meera" };

  it("reads the member's own blocks, newest first, each with a name, in one call", async () => {
    const database = fake({ data: [first, { member_id: "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e08", blocked_at: "2026-12-18T10:00:00Z", username: null }] });
    expect(await fetchBlockedMembers(database.client)).toEqual({
      ok: true,
      blocked: [
        { memberId: member, blockedAt: "2026-12-19T10:00:00Z", name: "Meera" },
        { memberId: "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e08", blockedAt: "2026-12-18T10:00:00Z", name: null },
      ],
    });
    expect(database.asked).toEqual([
      ["rpc", "blocked_members", { p_before_created_at: null, p_before_id: null, p_limit: BLOCKED_PAGE_SIZE }],
    ]);
  });

  it("asks for the next page only when a page came back full, from the last block's time and id, and stops at the first short page", async () => {
    const full = Array.from({ length: BLOCKED_PAGE_SIZE }, (_, n) => ({ ...first, member_id: `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}` }));
    const answers = [{ data: full }, { data: [first] }];
    const asked: unknown[] = [];
    const client = {
      rpc: (name: string, args: unknown) => {
        asked.push([name, args]);
        return Promise.resolve({ data: answers.shift()?.data ?? [], error: null });
      },
    } as unknown as CoreClient;
    const answer = await fetchBlockedMembers(client);
    expect(answer.ok && answer.blocked).toHaveLength(BLOCKED_PAGE_SIZE + 1);
    expect(asked).toEqual([
      ["blocked_members", { p_before_created_at: null, p_before_id: null, p_limit: BLOCKED_PAGE_SIZE }],
      ["blocked_members", { p_before_created_at: first.blocked_at, p_before_id: full[full.length - 1]!.member_id, p_limit: BLOCKED_PAGE_SIZE }],
    ]);
  });

  it("never asks more than a few pages, however many come back full", async () => {
    let calls = 0;
    const client = {
      rpc: () => {
        calls += 1;
        return Promise.resolve({ data: Array.from({ length: BLOCKED_PAGE_SIZE }, () => first), error: null });
      },
    } as unknown as CoreClient;
    await fetchBlockedMembers(client);
    expect(calls).toBe(BLOCKED_MAX_PAGES);
  });

  it("has failed when the database refuses, answers with something odd, or the call throws", async () => {
    for (const answer of [...plainFailures, { data: null }, { data: "odd" }]) {
      expect(await fetchBlockedMembers(fake(answer).client)).toEqual({ ok: false, reason: "failed" });
    }
  });
});
