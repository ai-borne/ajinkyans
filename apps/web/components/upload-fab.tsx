"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { copy } from "@/content/copy";
import { useUploadFab } from "@/view-models/use-upload-fab";

// The Feed's floating Add button: it opens the upload sheet in Me, carrying the batch the Feed is showing. It floats
// above the tab bar and the home indicator on a phone, and in the corner on a wide screen.
export function UploadFab({ batchYear }: { batchYear: number | null }) {
  const href = useUploadFab(batchYear);
  if (!href) return null;
  return (
    <>
      {/* Room at the end of the list, so the last photograph and its buttons can come clear of the floating button. */}
      <div aria-hidden="true" data-fab-room="" className="h-fab" />
      <Link
        href={href}
        aria-label={copy.profile.addPhotograph}
        className="fixed fab-offset z-40 inline-flex size-fab items-center justify-center rounded-full bg-fab text-on-fab shadow-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <Plus aria-hidden="true" className="size-7" />
      </Link>
    </>
  );
}
