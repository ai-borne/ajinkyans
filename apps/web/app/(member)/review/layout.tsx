import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { gateMember } from "@/lib/member-gate";
import { reviewPath } from "@/lib/member-route";

export default async function ReviewLayout({ children }: { children: ReactNode }) {
  await gateMember((viewer) => {
    const elsewhere = reviewPath(viewer.profile!.role);
    if (elsewhere) redirect(elsewhere);
  });
  return children;
}
