import { redirect } from "next/navigation";
import { DirectoryList } from "@/components/directory-list";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { getViewer, requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.nav.directory, robots: { index: false, follow: false } };

export default async function DirectoryPage() {
  const viewer = await getViewer();
  if (!viewer.vouchingEnabled) redirect("/archive");
  await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-heading">{copy.directory.title}</h1>
      <p className="max-w-xl text-text-muted">{copy.directory.lede}</p>
      <DirectoryList siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
    </main>
  );
}
