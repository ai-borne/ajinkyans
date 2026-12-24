"use client";

import type { ReactNode } from "react";
import type { FeedCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import type { ShareContext } from "@/lib/share-targets";
import { useArchive } from "@/view-models/use-archive";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveFilterSheet } from "./archive-filter-sheet";
import { ArchiveHeader } from "./archive-header";
import { ArchiveSkeleton } from "./archive-skeleton";
import { MemberGallery } from "./member-gallery";
import { PhotoLayoutSwitch } from "./photo-layout-switch";
import { ShareButton } from "./share-button";
import { UploadFab } from "./upload-fab";

// The Feed and a Batch page: a header with the title, the Grid or Single switch, Share and the Filter button, then the photographs.
export function ArchiveBrowser({
  title,
  presetBatch,
  passoutYear = null,
  role,
  memberId,
  canRemove = false,
  firstPhotos,
}: {
  title: string;
  presetBatch?: number;
  passoutYear?: number | null;
  // The member's role, for the Share sheet. The server checks again whatever is shared.
  role: string;
  // Who is looking: their own photographs have no Report.
  memberId: string;
  // Whether the viewer may remove photographs from the viewer's details. The server checks again either way.
  canRemove?: boolean;
  // The first page of photographs, when the server sent it with the screen.
  firstPhotos?: readonly FeedCard[];
}) {
  const archive = useArchive(presetBatch, passoutYear, firstPhotos);
  const presentation = archive.presentation;
  // The header keeps its buttons while the photographs load, so the grid under it does not move when they arrive.
  const offers = (button: boolean) => archive.client != null && (archive.blocked === "loading" || (archive.blocked == null && button));
  const shareContext: ShareContext = presetBatch != null ? { kind: "batch", year: presetBatch } : { kind: "archive" };
  const header = (
    <ArchiveHeader title={title}>
      {offers(presentation.showShare) ? <PhotoLayoutSwitch /> : null}
      {offers(presentation.showShare) ? <ShareButton context={shareContext} role={role} compact /> : null}
      {offers(presentation.showFilters) ? (
        <ArchiveFilterSheet
          activeFilters={archive.activeFilters}
          decades={archive.decades}
          decade={archive.decade}
          house={archive.house}
          occasion={archive.occasion}
          schoolNumber={archive.schoolNumber}
          onDecade={archive.setDecade}
          onHouse={archive.setHouse}
          onOccasion={archive.setOccasion}
          onSchoolNumber={archive.setSchoolNumber}
          onClear={archive.clearFilters}
        />
      ) : null}
    </ArchiveHeader>
  );
  const frame = (body: ReactNode) => (
    <div className="flex flex-col gap-6">
      {header}
      {body}
    </div>
  );

  if (!archive.client) return frame(<p>{copy.archive.missingKeys}</p>);
  if (archive.blocked === "loading") return frame(<ArchiveSkeleton />);
  if (archive.blocked === "error") return frame(<p className="text-action">{archive.error}</p>);
  if (presentation.mode === "invite" && presentation.invite && presentation.addLabel) {
    return frame(<ArchiveEmpty sentence={presentation.invite} action={presentation.addLabel} href={presentation.uploadHref} />);
  }

  return frame(
    <>
      {presentation.clearLabel ? (
        <ArchiveEmpty sentence={presentation.empty ?? ""} action={presentation.clearLabel} onAction={archive.clearFilters} />
      ) : (
        <MemberGallery photos={archive} empty={presentation.empty ?? ""} role={role} memberId={memberId} canRemove={canRemove} />
      )}
      <UploadFab batchYear={archive.batchYear} />
    </>,
  );
}
