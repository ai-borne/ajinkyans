"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { copy } from "@/content/copy";
import { useUploadFab } from "@/view-models/use-upload-fab";

// The floating Add button on the Feed, a Batch page and Me: it leads straight to the member's
// photographs, and to the sheet over the page once some are chosen, carrying the batch shown there. It
// floats above the tab bar and the home indicator on a phone, and in the corner on a wide screen. Before the script is here it is a link
// to the sheet, which has a button for the photographs.
export function UploadFab() {
  const fab = useUploadFab();
  if (!fab) return null;
  return (
    <section aria-label={copy.profile.addPhotograph}>
      {/* Room at the end of the page, so the last photograph and its buttons can come clear of the floating button, with the same gap as it has below it. */}
      <div aria-hidden="true" data-fab-room="" className="box-content h-fab pb-fab-gap" />
      <Link
        href={fab.href}
        onClick={fab.onClick}
        aria-label={copy.profile.addPhotograph}
        data-upload-fab=""
        className="fixed fab-offset z-40 inline-flex size-fab items-center justify-center rounded-full bg-fab text-on-fab shadow-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <Plus aria-hidden="true" className="size-7" />
      </Link>
    </section>
  );
}
