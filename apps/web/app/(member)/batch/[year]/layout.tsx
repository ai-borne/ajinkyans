import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ArchiveScreen } from "@/components/archive-screen";
import { FirstScreen } from "@/components/first-screen";
import { loadFirstPhotos } from "@/lib/first-photos";
import { uploadBatchPrefill } from "@/lib/upload-batch";

// Finished before loading.tsx is sent, so a year that cannot be a batch still gets a real not-found answer. There is no
// member gate here: a signed-out visitor may open a batch's address and is invited to sign in. For a member who
// opens it by its address, the batch is drawn here with its first photographs.
export default async function BatchLayout({ children, params }: { children: ReactNode; params: Promise<{ year: string }> }) {
  const year = uploadBatchPrefill((await params).year);
  if (year == null) notFound();
  const first = await loadFirstPhotos(year);
  return (
    <FirstScreen key={year} screen={first && <ArchiveScreen {...first} batchYear={year} />}>
      {children}
    </FirstScreen>
  );
}
