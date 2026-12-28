import { vi } from "vitest";
import { archiveTiles } from "@/view-models/archive-tiles";
import { memberImages } from "@/view-models/photo-images";
import type { useArchive } from "@/view-models/use-archive";
import { cardId, photoCard } from "./photo-card";
import { postsOf } from "./photo-post";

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
    showShare: true,
    empty: null,
    invite: null,
    addLabel: null,
    clearLabel: null,
    uploadHref: "/me?add=1&batch=2001",
    ...over,
  };
}

// Likes the screen is handed: nothing known yet, and every tap recorded.
export function fakeLikes(): Archive["likes"] {
  return { viewOf: vi.fn(() => ({ liked: false, count: 3 })), toggle: vi.fn(async () => undefined), likeByGesture: vi.fn() };
}

export function fakeArchive(over: Partial<Archive> = {}): Archive {
  return {
    client: {} as Archive["client"],
    presentation: fakePresentation(),
    blocked: null,
    decades: [1990, 2000],
    decade: "",
    house: "",
    occasion: "",
    schoolNumber: "",
    activeFilters: 0,
    chips: [],
    tiles: archiveTiles(postsOf(archivePhotos), memberImages),
    imagesFor: memberImages,
    loading: false,
    error: null,
    canLoadMore: false,
    moreFailed: false,
    setDecade: vi.fn(),
    setHouse: vi.fn(),
    setOccasion: vi.fn(),
    setSchoolNumber: vi.fn(),
    clearFilters: vi.fn(),
    loadMore: vi.fn(),
    openPhotograph: vi.fn(),
    closePhotograph: vi.fn(),
    previousPhotograph: vi.fn(),
    nextPhotograph: vi.fn(),
    removePhotograph: vi.fn(),
    removePost: vi.fn(),
    reachPost: vi.fn(),
    postOf: vi.fn(() => null),
    readTagsAgain: vi.fn(),
    previousPhoto: null,
    nextPhoto: null,
    place: null,
    openPhoto: null,
    likes: fakeLikes(),
    ...over,
  };
}
