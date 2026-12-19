import type { ReactNode } from "react";
import { vi } from "vitest";
import type { PhotoCard } from "@ajinkyans/core";
import { PhotographGallery } from "@/components/photograph-gallery";
import { copy } from "@/content/copy";
import { archiveTiles } from "@/view-models/archive-tiles";
import { memberImages } from "@/view-models/photo-images";
import { photoAlt } from "@/view-models/photograph-caption";

type GalleryProps = React.ComponentProps<typeof PhotographGallery>;

// The gallery with every handler a stub, for the gallery's screen tests. Anything a test cares about is passed in.
export function galleryProps(photos: readonly PhotoCard[], imagesFor: typeof memberImages = memberImages, over: Partial<GalleryProps> = {}): GalleryProps {
  return {
    tiles: archiveTiles(photos, imagesFor),
    imagesFor,
    loading: false,
    error: null,
    empty: copy.archive.empty,
    canLoadMore: false,
    openPhoto: null,
    detailHref: null,
    hasPrevious: false,
    hasNext: false,
    altFor: photoAlt,
    onLoadMore: vi.fn(),
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    ...over,
  };
}

export function galleryView(photos: readonly PhotoCard[], imagesFor: typeof memberImages = memberImages, open: PhotoCard | null = null, actions?: (photo: PhotoCard) => ReactNode) {
  return <PhotographGallery {...galleryProps(photos, imagesFor, { openPhoto: open, actionsFor: actions })} />;
}

// jsdom has no layout. This gives every element the width the page around the gallery would have.
export function screenWidth(width: number) {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(width);
}
