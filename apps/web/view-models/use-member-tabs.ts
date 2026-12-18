"use client";

import { usePathname } from "next/navigation";
import { memberTabs, type MemberTab } from "@/lib/member-nav";

// The bottom tabs for the page the member is on. Empty for anyone who is not a member.
export function useMemberTabs(input: { member: boolean; passoutYear: number | null }): MemberTab[] {
  const pathname = usePathname();
  return memberTabs({ ...input, pathname });
}
