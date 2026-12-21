import type { BlockedRow } from "./database-screens";
import type { CoreClient } from "./queries";
import { settleWrite, type WriteResult } from "./write-result";

export type BlockedMember = { memberId: string; blockedAt: string; name: string | null };
export type BlockedMembersResult = { ok: true; blocked: BlockedMember[] } | { ok: false; reason: "failed" };

type BlockClient = Pick<CoreClient, "from">;

// Only the blocked member's id is sent: the database fills in the blocker from the session. A block that is already
// there is left as it is, so blocking twice is not an error.
export async function blockMember(client: BlockClient, memberId: string): Promise<WriteResult> {
  return settleWrite(() =>
    client.from("member_blocks").upsert({ blocked_id: memberId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true }),
  );
}

// Removes by the blocked member's id only; the row rules keep it to the member's own block.
export async function unblockMember(client: BlockClient, memberId: string): Promise<WriteResult> {
  return settleWrite(() => client.from("member_blocks").delete().eq("blocked_id", memberId));
}

// A page of the member's blocks, and how many pages are read at most. A member with more blocks than the two multiply to
// (500) is not shown the oldest ones; the limit keeps one screen's work bounded.
export const BLOCKED_PAGE_SIZE = 100;
export const BLOCKED_MAX_PAGES = 5;

// The member's own blocks, newest first, each with the blocked member's name when it can be read (never a school number),
// in one call for a member with up to a page of blocks. The database never shows anyone who blocked them.
export async function fetchBlockedMembers(client: Pick<CoreClient, "rpc">): Promise<BlockedMembersResult> {
  const blocked: BlockedMember[] = [];
  let before: BlockedRow | null = null;
  try {
    for (let round = 0; round < BLOCKED_MAX_PAGES; round += 1) {
      const answer = await client.rpc("blocked_members", {
        p_before_created_at: before?.blocked_at ?? null,
        p_before_id: before?.member_id ?? null,
        p_limit: BLOCKED_PAGE_SIZE,
      });
      if (answer.error || !Array.isArray(answer.data)) return { ok: false, reason: "failed" };
      const rows: BlockedRow[] = answer.data;
      blocked.push(...rows.map((row) => ({ memberId: row.member_id, blockedAt: row.blocked_at, name: row.username })));
      const last = rows[rows.length - 1];
      if (rows.length < BLOCKED_PAGE_SIZE || !last) break;
      before = last;
    }
    return { ok: true, blocked };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
