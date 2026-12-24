"use client";

import { copy } from "@/content/copy";
import { PHOTO_BAR } from "@/lib/photo-place";
import { familyDetailRows } from "@/view-models/photo-details";
import { photoAlt } from "@/view-models/photograph-caption";
import { familyPostWords } from "@/view-models/post-card";
import { useShared } from "@/view-models/use-shared";
import { PhotoLayoutSwitch } from "./photo-layout-switch";
import { PhotographGallery } from "./photograph-gallery";

// A batch family link's posts. A post shows only its own facts (no member's name) in either layout and in the viewer,
// and offers no actions: a family visitor cannot like, report, share, tag or remove, and has no photograph page to go to.
export function SharedGallery() {
  const shared = useShared();
  return (
    <div className="flex flex-col gap-grid-2">
      {shared.tiles.length > 0 ? (
        <div {...{ [PHOTO_BAR]: "" }} className="photo-bar flex">
          <PhotoLayoutSwitch />
        </div>
      ) : null}
      <PhotographGallery
        tiles={shared.tiles}
        imagesFor={shared.imagesFor}
        loading={shared.loading}
        error={shared.error}
        empty={copy.shared.empty}
        canLoadMore={shared.canLoadMore}
        moreFailed={shared.moreFailed}
        openPhoto={shared.openPhoto}
        detailHref={null}
        previousPhoto={shared.previousPhoto}
        nextPhoto={shared.nextPhoto}
        place={shared.place}
        altFor={photoAlt}
        wordsFor={familyPostWords}
        detailsFor={familyDetailRows}
        onLoadMore={shared.loadMore}
        onOpen={shared.openPhotograph}
        onReachPost={shared.reachPost}
        onClose={shared.closePhotograph}
        onPrevious={shared.previousPhotograph}
        onNext={shared.nextPhotograph}
      />
    </div>
  );
}
