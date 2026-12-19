import { vi } from "vitest";
import { groupPhotographsByCaptureYear } from "@ajinkyans/core";
import { archiveTileGroups } from "@/view-models/archive-tiles";
import { memberImages } from "@/view-models/photo-images";
import type { useArchive } from "@/view-models/use-archive";
import { cardId, photoCard } from "./photo-card";

// A made-up archive view-model for the browser's screen tests, so what the screen draws is exactly what it is handed.
export type Archive = ReturnType<typeof useArchive>;

export const archivePhotos = [
  photoCard(cardId(1), { capture_on: "2001-05-01", width: 4000, height: 3000 }),
  photoCard(cardId(2), { capture_on: "2001-02-01", width: 4000, height: 3000 }),
  photoCard(cardId(3), { capture_on: "1998-06-21", width: 4000, height: 3000 }),
  photoCard(cardId(4), { capture_on: null, capture_year: null }),
];

export function fakePresentation(over: Partial<Archive["presentation"]> = {}): Archive["presentation"] {
  return {
    mode: "browse",
    showFilters: true,
    showFamilyLink: true,
    moreOpen: false,
    initialBatch: 2001,
    empty: null,
    invite: null,
    addLabel: null,
    uploadHref: "/me?add=1&batch=2001",
    ...over,
  };
}

export function fakeArchive(over: Partial<Archive> = {}): Archive {
  return {
    client: {} as Archive["client"],
    presentation: fakePresentation(),
    blocked: null,
    lockedBatch: false,
    batchYear: 2001,
    scope: "yours",
    decades: [1990, 2000],
    decade: "",
    house: "",
    occasion: "",
    schoolNumber: "",
    groups: archiveTileGroups(groupPhotographsByCaptureYear(archivePhotos), memberImages),
    imagesFor: memberImages,
    loading: false,
    error: null,
    canLoadMore: false,
    setScope: vi.fn(),
    toggleMore: vi.fn(),
    setDecade: vi.fn(),
    setHouse: vi.fn(),
    setOccasion: vi.fn(),
    setSchoolNumber: vi.fn(),
    loadMore: vi.fn(),
    openPhotograph: vi.fn(),
    closePhotograph: vi.fn(),
    previousPhotograph: vi.fn(),
    nextPhotograph: vi.fn(),
    hasPrevious: false,
    hasNext: false,
    openPhoto: null,
    ...over,
  };
}
