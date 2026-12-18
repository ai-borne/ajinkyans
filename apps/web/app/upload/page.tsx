import { UploadForm } from "@/components/upload-form";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { uploadBatchPrefill } from "@/lib/upload-batch";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.nav.upload, robots: { index: false, follow: false } };

export default async function UploadPage({ searchParams }: { searchParams: Promise<{ batch?: string }> }) {
  const viewer = await requireVouched();
  const batchYear = uploadBatchPrefill((await searchParams).batch);
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">{copy.upload.title}</h1>
      <p className="max-w-xl text-ink-900/80">{copy.upload.lede}</p>
      <UploadForm siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} batchYear={batchYear} captainReview={viewer.captainReview} />
    </main>
  );
}
