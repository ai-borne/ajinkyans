import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { gateMember } from "@/lib/member-gate";
import { loadPhoto } from "@/lib/photo-page";

// Looks the photograph up before the outline is sent, so one that is not there is a real not-found answer. The page uses
// the same lookup.
export default async function PhotoLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  await gateMember(async (viewer) => {
    if (!(await loadPhoto((await params).id, viewer.profile!.role))) notFound();
  });
  return children;
}
