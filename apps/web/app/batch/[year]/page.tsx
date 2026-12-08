import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasArchiveAccess, yearMax, YEAR_MIN } from "@ajinkyans/core";
import { ArchiveBrowser } from "@/components/archive-browser";
import { copy } from "@/content/copy";
import { getViewer } from "@/lib/viewer";

function validYear(year: string) {
  const yearNumber = Number(year);
  return Number.isInteger(yearNumber) && yearNumber >= YEAR_MIN && yearNumber <= yearMax() ? yearNumber : null;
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
      images: [{ url: "/og.png", width: 1200, height: 630 }],
    },
  };
}

export default async function BatchPage({ params }: { params: Promise<{ year: string }> }) {
  const yearNumber = validYear((await params).year);
  if (yearNumber == null) notFound();
  const viewer = await getViewer();
  const open = hasArchiveAccess(viewer.profile?.status, viewer.vouchingEnabled);
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-maroon-950">{copy.batch.title(yearNumber)}</h1>
      {open ? (
        <ArchiveBrowser presetBatch={yearNumber} />
      ) : (
        <div className="max-w-xl rounded-lg border border-maroon-800/10 bg-white p-6">
          <p>{copy.batch.closed(yearNumber)}</p>
          <Link className="mt-4 inline-flex text-maroon-800" href="/login">
            {copy.batch.signIn}
          </Link>
        </div>
      )}
    </main>
  );
}
