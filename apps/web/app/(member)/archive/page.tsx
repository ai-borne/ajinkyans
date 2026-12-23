import { redirect } from "next/navigation";
import { ArchiveScreen } from "@/components/archive-screen";
import { copy } from "@/content/copy";
import { enterPath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: copy.nav.feed, robots: { index: false, follow: false } };

export default async function ArchivePage() {
  const viewer = await getViewer();
  const next = enterPath(viewer);
  if (next !== "/archive" || !viewer.profile) redirect(next === "/archive" ? "/onboarding" : next);
  return <ArchiveScreen profile={viewer.profile} batchYear={null} />;
}
