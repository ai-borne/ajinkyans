// How a list of photographs is laid out: squares in a grid, or one whole photograph after another. The choice says nothing about
// who is looking. Where it is kept is lib/photo-layout-store.ts.

export const PHOTO_LAYOUTS = ["grid", "single"] as const;
export type PhotoLayout = (typeof PHOTO_LAYOUTS)[number];

export const DEFAULT_PHOTO_LAYOUT: PhotoLayout = "grid";

// How many photographs a list asks for ahead of everything else: about what a phone shows before anyone scrolls. In the grid that is
// its top rows of small thumbnails. One shown whole is many times heavier, so there it is the first alone.
const FIRST_IN_SIGHT: Record<PhotoLayout, number> = { grid: 6, single: 1 };

/** Whether the photograph at this place in a list, counted from nought, is among the first the member sees. */
export const isFirstInSight = (layout: PhotoLayout, place: number): boolean => place < FIRST_IN_SIGHT[layout];

/** What is kept can be changed by anybody, so whatever is not one of the two known words is the grid. */
export function parsePhotoLayout(value: unknown): PhotoLayout {
  return PHOTO_LAYOUTS.find((layout) => layout === value) ?? DEFAULT_PHOTO_LAYOUT;
}
