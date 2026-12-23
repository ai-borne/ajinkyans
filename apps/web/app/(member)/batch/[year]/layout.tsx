import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { uploadBatchPrefill } from "@/lib/upload-batch";

// Finished before loading.tsx is sent, so a year that cannot be a batch still gets a real not-found answer. There is no
// member gate here: a signed-out visitor may open a batch's address and is invited to sign in.
export default async function BatchLayout({ children, params }: { children: ReactNode; params: Promise<{ year: string }> }) {
  if (uploadBatchPrefill((await params).year) == null) notFound();
  return children;
}
