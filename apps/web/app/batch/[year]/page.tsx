import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { yearMax, YEAR_MIN } from "@ajinkyans/core";
import { ArchiveBrowser } from "@/components/archive-browser";
import { getViewer } from "@/lib/viewer";

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  const { year } = await params;
  const yearNumber = Number(year);
  if (!Number.isInteger(yearNumber) || yearNumber < YEAR_MIN || yearNumber > yearMax()) {
    return { title: "Not found", robots: { index: false, follow: false } };
  }
  return {
    title: `Batch ${year}`,
    robots: { index: false, follow: false },
    openGraph: {
      title: `Ajinkyans · Batch ${year}`,
      description: `Reunion photographs for the ${year} batch of Sainik School Satara.`,
      images: [{ url: "/og.png", width: 1200, height: 630 }],
    },
  };
}

export default async function BatchPage({ params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const yearNumber = Number(year);
  if (!Number.isInteger(yearNumber) || yearNumber < YEAR_MIN || yearNumber > yearMax()) notFound();
  const viewer = await getViewer();
  const open = viewer.profile?.status === "vouched";
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-maroon-950">Batch {yearNumber}</h1>
      {open ? (
        <ArchiveBrowser presetBatch={yearNumber} />
      ) : (
        <div className="max-w-xl rounded-lg border border-maroon-800/10 bg-white p-6">
          <p>Photographs from Batch {yearNumber} are visible to vouched alumni.</p>
          <Link className="mt-4 inline-flex text-maroon-800" href="/login">
            Sign in to view this batch
          </Link>
        </div>
      )}
    </main>
  );
}
