"use client";

import { copy } from "@/content/copy";
import { photoAlt, photoCaptionLines } from "@/view-models/photograph-caption";
import { useGlance } from "@/view-models/use-glance";
import { PhotographGallery } from "./photograph-gallery";

export function GlanceGallery() {
  const glance = useGlance();
  return (
    <PhotographGallery
      groups={glance.groups}
      imagesFor={glance.imagesFor}
      loading={glance.loading}
      error={glance.error}
      empty={copy.glance.empty}
      canLoadMore={glance.canLoadMore}
      openPhoto={glance.openPhoto}
      detailHref={null}
      hasPrevious={glance.hasPrevious}
      hasNext={glance.hasNext}
      linesFor={(photo) => photoCaptionLines(photo, { includeBatch: true })}
      captionsOnTile
      altFor={photoAlt}
      onLoadMore={glance.loadMore}
      onOpen={glance.openPhotograph}
      onClose={glance.closePhotograph}
      onPrevious={glance.previousPhotograph}
      onNext={glance.nextPhotograph}
    />
  );
}
