import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ArchiveBrowser } from "@/components/archive-browser";
import { copy } from "@/content/copy";
import { GLANCE_COOKIE } from "@/lib/glance-cookie";
import { canDeletePhoto } from "@/lib/photo-access";
import { archiveEntry } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: copy.nav.feed, robots: { index: false, follow: false } };

export default async function ArchivePage() {
  const viewer = await getViewer();
  const glance = (await cookies()).get(GLANCE_COOKIE)?.value ?? null;
  const next = archiveEntry(viewer, glance);
  if (next !== "/archive" || !viewer.profile) redirect(next === "/archive" ? "/onboarding" : next);
  return (
    <main>
      <ArchiveBrowser title={copy.nav.feed} passoutYear={viewer.profile.passout_year} role={viewer.profile.role} memberId={viewer.profile.id} canRemove={canDeletePhoto(viewer.profile.role)} />
    </main>
  );
}
