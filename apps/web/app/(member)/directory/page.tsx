import { redirect } from "next/navigation";
import { DirectoryList } from "@/components/directory-list";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { getViewer, requireVouched } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";

export const metadata = { title: copy.nav.directory, robots: { index: false, follow: false } };

export default async function DirectoryPage() {
  const viewer = await getViewer();
  if (!viewer.vouchingEnabled) redirect("/archive");
  await requireVouched();
  return (
    <main className="grid gap-4">
      <PageTitle>{copy.directory.title}</PageTitle>
      <p className="max-w-reading text-text-muted">{copy.directory.lede}</p>
      <p className="max-w-reading text-text-muted">{copy.directory.limits}</p>
      <DirectoryList siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
    </main>
  );
}
