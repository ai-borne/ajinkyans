import type { ReactNode } from "react";
import { ArchiveScreen } from "@/components/archive-screen";
import { FirstScreen } from "@/components/member-shell";
import { loadFirstPhotos } from "@/lib/first-photos";
import { gateMember } from "@/lib/member-gate";

// Checks the member before the outline is sent. Opened by its address, the Feed is drawn here with its first photographs.
export default async function ArchiveLayout({ children }: { children: ReactNode }) {
  const [, first] = await Promise.all([gateMember(), loadFirstPhotos(null)]);
  return <FirstScreen screen={first && <ArchiveScreen {...first} batchYear={null} />}>{children}</FirstScreen>;
}
