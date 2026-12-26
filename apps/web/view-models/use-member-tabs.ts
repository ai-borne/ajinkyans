"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useOptionalSupabase } from "@/components/providers-context";
import { memberTabs, type MemberTab } from "@/lib/member-nav";
import { firstOwnPosts, firstPostsOf } from "./first-lists";

/**
 * The member's tabs for the page they are on. None for anyone who is not a member. `onOpen` is for the tap: it begins to read the tab's
 * list at once, while the page behind it is still on its way, and asks for nothing if the list was read a moment ago.
 */
export function useMemberTabs({ memberId, passoutYear }: { memberId: string | null; passoutYear: number | null }): (MemberTab & { onOpen: () => void })[] {
  const pathname = usePathname();
  const queries = useQueryClient();
  // Without a session no screen asks for a list either.
  const signedIn = useOptionalSupabase() != null;

  function readList(id: MemberTab["id"]) {
    if (!signedIn || memberId == null) return;
    if (id === "me") void queries.prefetchQuery(firstOwnPosts(memberId));
    else void queries.prefetchQuery(firstPostsOf(id === "batch" ? passoutYear : null));
  }

  return memberTabs({ member: memberId != null, passoutYear, pathname }).map((tab) => ({ ...tab, onOpen: () => readList(tab.id) }));
}
