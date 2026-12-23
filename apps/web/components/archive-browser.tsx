"use client";

import type { ReactNode } from "react";
import type { FeedCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import type { ShareContext } from "@/lib/share-targets";
import { photoAlt } from "@/view-models/photograph-caption";
import { useArchive } from "@/view-models/use-archive";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveFilterSheet } from "./archive-filter-sheet";
import { ArchiveHeader } from "./archive-header";
import { ArchiveSkeleton } from "./archive-skeleton";
import { PhotoActions } from "./photo-actions";
import { PhotoManage } from "./photo-manage";
import { PhotographGallery } from "./photograph-gallery";
import { ShareButton } from "./share-button";
import { UploadFab } from "./upload-fab";

// The Feed and a Batch page: a header with the title, Share and the Filter button, then the square grid.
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
    <ArchiveHeader title={title} stacked={presetBatch != null}>
      {offers(presentation.showShare) ? <ShareButton context={shareContext} role={role} /> : null}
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
    <div className="grid gap-6">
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
      <PhotographGallery
        tiles={archive.tiles}
        imagesFor={archive.imagesFor}
        loading={archive.loading}
        error={archive.error}
        empty={presentation.empty ?? ""}
        canLoadMore={archive.canLoadMore}
        openPhoto={archive.openPhoto}
        detailHref={archive.openPhoto ? `/photo/${archive.openPhoto.id}` : null}
        hasPrevious={archive.hasPrevious}
        hasNext={archive.hasNext}
        altFor={photoAlt}
        actionsFor={(photo) => (
          <PhotoManage photoId={photo.id} canRemove={canRemove} onRemoved={() => archive.removePhotograph(photo.id)} />
        )}
        actionRowFor={(photo) => (
          <PhotoActions
            photoId={photo.id}
            updatedAt={photo.updated_at ?? null}
            role={role}
            held={photo.held === true}
            likes={archive.likes}
            memberId={memberId}
            uploader={{ id: photo.uploader_id, name: photo.uploader_username }}
            tone="viewer"
          />
        )}
        onLike={archive.likes.likeByGesture}
        onLoadMore={archive.loadMore}
        onOpen={archive.openPhotograph}
        onClose={archive.closePhotograph}
        onPrevious={archive.previousPhotograph}
        onNext={archive.nextPhotograph}
      />
      <UploadFab batchYear={archive.batchYear} />
    </>,
  );
}
