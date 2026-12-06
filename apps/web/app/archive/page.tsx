import { ArchiveBrowser } from "@/components/archive-browser";
import { copy } from "@/content/copy";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.archive.title, robots: { index: false, follow: false } };

export default async function ArchivePage() {
  await requireVouched();
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-maroon-950">{copy.archive.title}</h1>
      <ArchiveBrowser />
    </main>
  );
}
