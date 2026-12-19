"use client";

import { copy } from "@/content/copy";
import { photoAlt, photoCaptionLines, useArchive } from "@/view-models/use-archive";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveFilters } from "./archive-filters";
import { ArchiveSkeleton } from "./archive-skeleton";
import { FamilyLink } from "./family-link";
import { PhotographGallery } from "./photograph-gallery";
import { UploadFab } from "./upload-fab";

export function ArchiveBrowser({
  presetBatch,
  passoutYear = null,
  canRotate = false,
}: {
  presetBatch?: number;
  passoutYear?: number | null;
  canRotate?: boolean;
}) {
  const archive = useArchive(presetBatch, passoutYear);
  if (!archive.client) return <p>{copy.archive.missingKeys}</p>;
  if (archive.blocked === "loading") return <ArchiveSkeleton />;
  if (archive.blocked === "error") return <p className="text-action">{archive.error}</p>;

  const presentation = archive.presentation;
  if (presentation.mode === "invite" && presentation.invite && presentation.addLabel) {
    return <ArchiveEmpty sentence={presentation.invite} action={presentation.addLabel} href={presentation.uploadHref} />;
  }

  return (
    <div className="grid gap-6">
      {presentation.showFamilyLink ? <FamilyLink canRotate={canRotate} /> : null}
      {presentation.showFilters ? (
        <ArchiveFilters
          lockedBatch={archive.lockedBatch}
          yourBatch={presentation.initialBatch}
          scope={archive.scope}
          moreOpen={presentation.moreOpen}
          decades={archive.decades}
          decade={archive.decade}
          house={archive.house}
          occasion={archive.occasion}
          schoolNumber={archive.schoolNumber}
          onScope={archive.setScope}
          onMore={archive.toggleMore}
          onDecade={archive.setDecade}
          onHouse={archive.setHouse}
          onOccasion={archive.setOccasion}
          onSchoolNumber={archive.setSchoolNumber}
        />
      ) : null}
      <PhotographGallery
        groups={archive.groups}
        imagesFor={archive.imagesFor}
        loading={archive.loading}
        error={archive.error}
        empty={presentation.empty ?? ""}
        canLoadMore={archive.canLoadMore}
        openPhoto={archive.openPhoto}
        detailHref={archive.openPhoto ? `/photo/${archive.openPhoto.id}` : null}
        hasPrevious={archive.hasPrevious}
        hasNext={archive.hasNext}
        linesFor={photoCaptionLines}
        altFor={photoAlt}
        onLoadMore={archive.loadMore}
        onOpen={archive.openPhotograph}
        onClose={archive.closePhotograph}
        onPrevious={archive.previousPhotograph}
        onNext={archive.nextPhotograph}
      />
      <UploadFab batchYear={archive.batchYear} />
    </div>
  );
}
