"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchBlockedMembers, fetchMemberNames, unblockMember } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";

export type BlockedMemberRow = { id: string; name: string };

const noMembers: BlockedMemberRow[] = [];

async function readBlocked(client: CoreClient): Promise<BlockedMemberRow[]> {
  const answer = await fetchBlockedMembers(client);
  if (!answer.ok) throw new Error(answer.reason);
  const names = await fetchMemberNames(client, answer.blocked.map((row) => row.memberId));
  return answer.blocked.map((row) => ({ id: row.memberId, name: names.get(row.memberId) ?? copy.block.unnamed }));
}

/**
 * Settings' blocked list: the member's own blocks, newest first, each named (never by school number), and Unblock.
 * The rules show each member only the blocks they made, so nobody can learn who blocked them. Unblocking reads every
 * list again, so the unblocked member's photographs come back to the Feed.
 */
export function useBlockedMembers() {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["blocked-members"], queryFn: () => readBlocked(client as CoreClient), enabled: client != null });
  const [busyId, setBusyId] = useState<string | null>(null);
  const members = query.data ?? noMembers;

  async function unblock(id: string) {
    if (!client || busyId) return;
    const name = members.find((member) => member.id === id)?.name ?? copy.block.unnamed;
    setBusyId(id);
    try {
      const answer = await unblockMember(client, id);
      if (!answer.ok) {
        toast.error(copy.block.unblockFailed);
        return;
      }
      toast.success(copy.block.unblocked(name));
      await queries.invalidateQueries();
    } finally {
      setBusyId(null);
    }
  }

  return { loading: query.isLoading, failed: query.isError, members, busyId, unblock };
}
