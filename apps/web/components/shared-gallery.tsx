"use client";

import { copy } from "@/content/copy";
import { familyDetailRows } from "@/view-models/photo-details";
import { photoAlt } from "@/view-models/photograph-caption";
import { useShared } from "@/view-models/use-shared";
import { PhotographGallery } from "./photograph-gallery";

// A batch family link's grid. Its viewer shows only the photograph's own facts (no member's name) and offers no actions:
// a family visitor cannot like, report, share, tag or remove, and has no photograph page to go to.
export function SharedGallery() {
  const shared = useShared();
  return (
    <PhotographGallery
      tiles={shared.tiles}
      imagesFor={shared.imagesFor}
      loading={shared.loading}
      error={shared.error}
      empty={copy.shared.empty}
      canLoadMore={shared.canLoadMore}
      openPhoto={shared.openPhoto}
      detailHref={null}
      hasPrevious={shared.hasPrevious}
      hasNext={shared.hasNext}
      altFor={photoAlt}
      detailsFor={familyDetailRows}
      onLoadMore={shared.loadMore}
      onOpen={shared.openPhotograph}
      onClose={shared.closePhotograph}
      onPrevious={shared.previousPhotograph}
      onNext={shared.nextPhotograph}
    />
  );
}
