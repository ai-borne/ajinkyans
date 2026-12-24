/**
 * Keeps a member's place in a list of photographs while it is laid out another way: the photograph they were looking at is put
 * back where they can see it. The web version of the page is here; an app's own list would answer the same few questions.
 */
export type PhotoOnPage = { id: string; top: number; bottom: number };
export type PlacePage = {
  /** Every photograph in the list, in order, measured from the top of the screen. */
  seen: () => PhotoOnPage[];
  /** Where the photographs come out from under whatever stays at the top of the screen. */
  line: () => number;
  scrollTop: () => number;
  scrollBy: (distance: number) => void;
};

/** Marks the row of buttons over a list of photographs, which stays at the top of the screen. */
export const PHOTO_BAR = "data-photo-bar";

const browserPage: PlacePage = {
  seen: () =>
    [...document.querySelectorAll<HTMLElement>("[data-photo-id]")].map((photo) => {
      const { top, bottom } = photo.getBoundingClientRect();
      return { id: photo.dataset.photoId!, top, bottom };
    }),
  line: () => Math.max(0, document.querySelector(`[${PHOTO_BAR}]`)?.getBoundingClientRect().bottom ?? 0),
  scrollTop: () => window.scrollY,
  scrollBy: (distance) => window.scrollBy({ top: distance, behavior: "instant" }),
};

export type PlaceKeeper = { note: () => void; restore: () => void };

export function placeKeeper(page: PlacePage = browserPage): PlaceKeeper {
  let noted: PhotoOnPage | null = null;
  // Where the last move left the page. Until the member scrolls, the photograph they started from is still the one they mean,
  // though in a grid it may stand behind others in its row.
  let left: { id: string; scrollTop: number } | null = null;
  return {
    note() {
      const photos = page.seen();
      const line = page.line();
      const before = left?.scrollTop === page.scrollTop() ? photos.find(({ id }) => id === left?.id) : undefined;
      noted = before ?? photos.find(({ top, bottom }) => (top + bottom) / 2 >= line) ?? photos.at(-1) ?? null;
    },
    restore() {
      const now = noted && page.seen().find(({ id }) => id === noted!.id);
      if (noted && now) {
        const wanted = Math.max(noted.top, page.line());
        if (now.top !== wanted) page.scrollBy(now.top - wanted);
        left = { id: noted.id, scrollTop: page.scrollTop() };
      }
      noted = null;
    },
  };
}
