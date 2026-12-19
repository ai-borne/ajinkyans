"use client";

import { copy } from "@/content/copy";
import { photoAlt } from "@/view-models/photograph-caption";
import { useGlance } from "@/view-models/use-glance";
import { PhotographGallery } from "./photograph-gallery";

// The family link's grid. Its viewer shows the details (names only) and offers no actions: a family member cannot tag
// or remove, and has no photograph page to go to.
export function GlanceGallery() {
  const glance = useGlance();
  return (
    <PhotographGallery
      tiles={glance.tiles}
      imagesFor={glance.imagesFor}
      loading={glance.loading}
      error={glance.error}
      empty={copy.glance.empty}
      canLoadMore={glance.canLoadMore}
      openPhoto={glance.openPhoto}
      detailHref={null}
      hasPrevious={glance.hasPrevious}
      hasNext={glance.hasNext}
      altFor={photoAlt}
      onLoadMore={glance.loadMore}
      onOpen={glance.openPhotograph}
      onClose={glance.closePhotograph}
      onPrevious={glance.previousPhotograph}
      onNext={glance.nextPhotograph}
    />
  );
}
