import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { gateMember } from "@/lib/member-gate";

export default async function DirectoryLayout({ children }: { children: ReactNode }) {
  await gateMember((viewer) => {
    if (!viewer.vouchingEnabled) redirect("/archive");
  });
  return children;
}
