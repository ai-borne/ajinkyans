import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ArchiveBrowser } from "@/components/archive-browser";
import { FamilyLink } from "@/components/family-link";
import { copy } from "@/content/copy";
import { GLANCE_COOKIE } from "@/lib/glance-cookie";
import { archiveEntry } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: copy.archive.title, robots: { index: false, follow: false } };

export default async function ArchivePage() {
  const viewer = await getViewer();
  const glance = (await cookies()).get(GLANCE_COOKIE)?.value ?? null;
  const next = archiveEntry(viewer, glance);
  if (next !== "/archive" || !viewer.profile) redirect(next === "/archive" ? "/onboarding" : next);
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-maroon-950">{copy.archive.title}</h1>
      <FamilyLink canRotate={viewer.profile.role === "admin"} />
      <ArchiveBrowser />
    </main>
  );
}
