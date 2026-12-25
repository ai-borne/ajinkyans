import type { ReactNode } from "react";
import { vi } from "vitest";
import type { PhotoCard } from "@ajinkyans/core";
import type { FeedCard } from "@ajinkyans/core/client";
import { PhotographGallery } from "@/components/photograph-gallery";
import { copy } from "@/content/copy";
import { archiveTiles } from "@/view-models/archive-tiles";
import { memberImages } from "@/view-models/photo-images";
import { memberPostWords } from "@/view-models/post-card";
import { photoAlt } from "@/view-models/photograph-caption";
import { postsOf } from "./photo-post";

type GalleryProps = React.ComponentProps<typeof PhotographGallery>;

// The gallery with every handler a stub, for the gallery's screen tests. Anything a test cares about is passed in.
export function galleryProps(photos: readonly FeedCard[], imagesFor: typeof memberImages = memberImages, over: Partial<GalleryProps> = {}): GalleryProps {
  return {
    tiles: archiveTiles(postsOf(photos), imagesFor),
    imagesFor,
    loading: false,
    error: null,
    empty: copy.archive.empty,
    canLoadMore: false,
    moreFailed: false,
    wordsFor: memberPostWords,
    openPhoto: null,
    detailHref: null,
    previousPhoto: null,
    nextPhoto: null,
    place: null,
    altFor: photoAlt,
    onLoadMore: vi.fn(),
    onOpen: vi.fn(),
    onReachPost: vi.fn(),
    onClose: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    ...over,
  };
}

export function galleryView(photos: readonly FeedCard[], imagesFor: typeof memberImages = memberImages, open: PhotoCard | null = null, actions?: (photo: PhotoCard) => ReactNode) {
  return <PhotographGallery {...galleryProps(photos, imagesFor, { openPhoto: open, actionsFor: actions })} />;
}
