import { vi } from "vitest";
import type { PhotoCard } from "@ajinkyans/core";
import { PhotographGallery } from "@/components/photograph-gallery";
import { copy } from "@/content/copy";
import { archiveTileGroups } from "@/view-models/archive-tiles";
import type { memberImages } from "@/view-models/photo-images";
import { photoAlt, photoCaptionLines } from "@/view-models/photograph-caption";

// The gallery with one year of photographs and every handler a stub, for the gallery's screen tests.
export function galleryView(photos: PhotoCard[], imagesFor: typeof memberImages, open: PhotoCard | null = null) {
  return (
    <PhotographGallery
      groups={archiveTileGroups([{ year: 1998, photos }], imagesFor)}
      imagesFor={imagesFor}
      loading={false}
      error={null}
      empty={copy.archive.empty}
      canLoadMore={false}
      openPhoto={open}
      detailHref={null}
      hasPrevious={false}
      hasNext={false}
      linesFor={(photo) => photoCaptionLines(photo, { includeBatch: true })}
      altFor={photoAlt}
      onLoadMore={vi.fn()}
      onOpen={vi.fn()}
      onClose={vi.fn()}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
    />
  );
}
