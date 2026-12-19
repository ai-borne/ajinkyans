import type { CoreClient } from "./queries";
import { settleWrite, type WriteResult } from "./write-result";

export type BlockedMember = { memberId: string; blockedAt: string };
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

// The member's own blocks, newest first. The rules never show anyone who blocked them.
export async function fetchBlockedMembers(client: BlockClient): Promise<BlockedMembersResult> {
  try {
    const { data, error } = await client.from("member_blocks").select("blocked_id, created_at").order("created_at", { ascending: false });
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    return { ok: true, blocked: data.map((row) => ({ memberId: row.blocked_id, blockedAt: row.created_at })) };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
