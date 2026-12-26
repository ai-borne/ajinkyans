"use client";

import type { ReactNode } from "react";
import type { FeedPost } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import type { ShareContext } from "@/lib/share-targets";
import { useArchive } from "@/view-models/use-archive";
import { useOfferPhotoTools } from "@/view-models/use-photo-tools";
import { useShareSheet } from "@/view-models/use-share-sheet";
import { useSheet } from "@/view-models/use-sheet";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveFilterSheet } from "./archive-filter-sheet";
import { ArchiveSkeleton } from "./archive-skeleton";
import { FilterChips } from "./filter-chips";
import { MemberGallery } from "./member-gallery";
import { OpenShareSheet } from "./open-share-sheet";
import { PhotoPageTitle } from "./photo-page-title";

// The Me tab's own small part is handed out from here, so that whichever tab is opened first brings the script of all three. From its
// own file it would be fetched after the first tap, and hold the finished screen back.
export { MyPhotos } from "./my-photos";

// The Feed and a Batch page: the filters that are on, then the photographs. Its layout, Filter and Share buttons are in the top bar.
export function ArchiveBrowser({
  title,
  presetBatch,
  passoutYear = null,
  role,
  memberId,
  canRemove = false,
  firstPosts,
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
  // The first page of posts, when the server sent it with the screen.
  firstPosts?: readonly FeedPost[];
}) {
  const archive = useArchive(presetBatch, passoutYear, firstPosts);
  const presentation = archive.presentation;
  const shareContext: ShareContext = presetBatch != null ? { kind: "batch", year: presetBatch } : { kind: "archive" };
  const share = useShareSheet(shareContext, { role });
  const filterSheet = useSheet();
  // The buttons are there while the photographs load, and gone where there are none to lay out, filter or share.
  const waiting = archive.blocked === "loading";
  useOfferPhotoTools({
    shown: archive.client != null && (waiting || (archive.blocked == null && presentation.showShare && presentation.showFilters)),
    filters: archive.activeFilters,
    onShare: share.sheet.show,
    onFilter: filterSheet.show,
  });
  const frame = (body: ReactNode) => (
    <>
      <PhotoPageTitle>{title}</PhotoPageTitle>
      <FilterChips chips={archive.chips} />
      {body}
      <ArchiveFilterSheet
        sheet={filterSheet}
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
      <OpenShareSheet share={share} />
    </>
  );

  if (!archive.client) return frame(<p>{copy.archive.missingKeys}</p>);
  if (waiting) return frame(<ArchiveSkeleton />);
  if (archive.blocked === "error") return frame(<p role="alert" className="text-action">{archive.error}</p>);
  if (presentation.mode === "invite" && presentation.invite && presentation.addLabel) {
    return frame(<ArchiveEmpty sentence={presentation.invite} action={presentation.addLabel} href={presentation.uploadHref} />);
  }

  return frame(
    presentation.clearLabel ? (
      <ArchiveEmpty sentence={presentation.empty ?? ""} action={presentation.clearLabel} onAction={archive.clearFilters} />
    ) : (
      <MemberGallery photos={archive} empty={presentation.empty ?? ""} role={role} memberId={memberId} canRemove={canRemove} />
    ),
  );
}
