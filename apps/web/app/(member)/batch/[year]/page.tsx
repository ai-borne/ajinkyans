import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasArchiveAccess } from "@ajinkyans/core";
import { ArchiveScreen } from "@/components/archive-screen";
import { copy } from "@/content/copy";
import { batchGateCopy } from "@/lib/batch-gate";
import { TAB_KEPT_SECONDS } from "@/lib/kept-tabs";
import { socialImageTag } from "@/lib/site-metadata";
import { uploadBatchPrefill } from "@/lib/upload-batch";
import { getViewer } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";

export const unstable_dynamicStaleTime = TAB_KEPT_SECONDS;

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
  if (viewer.profile && hasArchiveAccess(viewer.profile.status, viewer.vouchingEnabled)) {
    return <ArchiveScreen profile={viewer.profile} batchYear={yearNumber} />;
  }
  const gate = batchGateCopy(viewer.vouchingEnabled);
  return (
    <main className="grid gap-6">
      <PageTitle>{copy.batch.title(yearNumber)}</PageTitle>
      <div className="max-w-reading rounded-lg border border-border-subtle bg-surface-raised p-6">
        <p className="text-lg leading-7">{gate.mode === "open" ? gate.story : gate.sentence(yearNumber)}</p>
        <Link className="mt-4 touch-target text-accent" href="/login">
          {gate.signIn}
        </Link>
      </div>
    </main>
  );
}
