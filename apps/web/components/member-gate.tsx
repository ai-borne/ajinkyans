import type { ReactNode } from "react";
import { gateMember } from "@/lib/member-gate";

// The layout beside a member screen's loading.tsx, for a screen that is open to every member.
export async function MemberGate({ children }: { children: ReactNode }) {
  await gateMember();
  return children;
}
