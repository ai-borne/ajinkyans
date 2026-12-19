import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasArchiveAccess } from "@ajinkyans/core";
import { ArchiveBrowser } from "@/components/archive-browser";
import { copy } from "@/content/copy";
import { batchGateCopy } from "@/lib/batch-gate";
import { canDeletePhoto } from "@/lib/photo-access";
import { socialImageTag } from "@/lib/site-metadata";
import { uploadBatchPrefill } from "@/lib/upload-batch";
import { getViewer } from "@/lib/viewer";

function validYear(year: string) {
  return uploadBatchPrefill(year);
}

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  const yearNumber = validYear((await params).year);
  if (yearNumber == null) return { title: copy.notFound, robots: { index: false, follow: false } };
  const year = String(yearNumber);
  return {
    title: copy.meta.batch(year),
    robots: { index: false, follow: false },
    openGraph: {
      title: copy.meta.batchSocial(year),
      description: copy.meta.batchDescription(year),
      images: [socialImageTag],
    },
  };
}

export default async function BatchPage({ params }: { params: Promise<{ year: string }> }) {
  const yearNumber = validYear((await params).year);
  if (yearNumber == null) notFound();
  const viewer = await getViewer();
  const open = hasArchiveAccess(viewer.profile?.status, viewer.vouchingEnabled);
  const gate = batchGateCopy(viewer.vouchingEnabled);
  const title = copy.batch.title(yearNumber);
  if (open) {
    return (
      <main>
        <ArchiveBrowser
          title={title}
          presetBatch={yearNumber}
          passoutYear={viewer.profile?.passout_year ?? null}
          role={viewer.profile?.role ?? ""}
          memberId={viewer.profile?.id ?? ""}
          canRemove={canDeletePhoto(viewer.profile?.role ?? "")}
        />
      </main>
    );
  }
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-heading">{title}</h1>
      <div className="max-w-xl rounded-lg border border-border-subtle bg-surface-raised p-6">
        <p className="text-lg leading-7">{gate.mode === "open" ? gate.story : gate.sentence(yearNumber)}</p>
        <Link className="mt-4 inline-flex min-h-11 items-center text-accent" href="/login">
          {gate.signIn}
        </Link>
      </div>
    </main>
  );
}
