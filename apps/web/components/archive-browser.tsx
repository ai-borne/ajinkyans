"use client";

import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { photoAlt } from "@/view-models/photograph-caption";
import { useArchive } from "@/view-models/use-archive";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveFilterSheet } from "./archive-filter-sheet";
import { ArchiveSkeleton } from "./archive-skeleton";
import { FamilyLink } from "./family-link";
import { PhotoActions } from "./photo-actions";
import { PhotographGallery } from "./photograph-gallery";
import { UploadFab } from "./upload-fab";

// The Feed and a Batch page: a header with the title and the Filter button, then the square grid.
export function ArchiveBrowser({
  title,
  presetBatch,
  passoutYear = null,
  canRotate = false,
  canRemove = false,
}: {
  title: string;
  presetBatch?: number;
  passoutYear?: number | null;
  canRotate?: boolean;
  // Whether the viewer may remove photographs from the viewer's details. The server checks again either way.
  canRemove?: boolean;
}) {
  const archive = useArchive(presetBatch, passoutYear);
  const presentation = archive.presentation;
  const ready = archive.client != null && archive.blocked == null;
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-grid-2">
      <h1 className="text-4xl text-heading">{title}</h1>
      {ready && presentation.showFilters ? (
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
    </div>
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
      {presentation.showFamilyLink ? <FamilyLink canRotate={canRotate} /> : null}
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
          <PhotoActions photoId={photo.id} canRemove={canRemove} onRemoved={() => archive.removePhotograph(photo.id)} />
        )}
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
