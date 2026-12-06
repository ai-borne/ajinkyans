import { UploadForm } from "@/components/upload-form";
import { workerEnv } from "@/lib/env";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: "Upload", robots: { index: false, follow: false } };

export default async function UploadPage() {
  await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Add a photograph</h1>
      <p className="max-w-xl text-ink-900/80">
        The original file is not kept. Location and camera details are removed, and a clean WebP copy is stored privately.
      </p>
      <UploadForm siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
    </main>
  );
}
