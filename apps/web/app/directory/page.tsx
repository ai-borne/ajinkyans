import { DirectoryList } from "@/components/directory-list";
import { workerEnv } from "@/lib/env";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: "Directory", robots: { index: false, follow: false } };

export default async function DirectoryPage() {
  await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Waiting to be recognised</h1>
      <p className="max-w-xl text-ink-900/80">Confirm a school number only if you know that Ajinkyan.</p>
      <DirectoryList siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
    </main>
  );
}
