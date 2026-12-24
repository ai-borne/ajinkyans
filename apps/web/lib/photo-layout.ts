// How a list of photographs is laid out: squares in a grid, or one whole photograph after another. The choice says nothing about
// who is looking. Where it is kept is lib/photo-layout-store.ts.

export const PHOTO_LAYOUTS = ["grid", "single"] as const;
export type PhotoLayout = (typeof PHOTO_LAYOUTS)[number];

export const DEFAULT_PHOTO_LAYOUT: PhotoLayout = "grid";

/** What is kept can be changed by anybody, so whatever is not one of the two known words is the grid. */
export function parsePhotoLayout(value: unknown): PhotoLayout {
  return PHOTO_LAYOUTS.find((layout) => layout === value) ?? DEFAULT_PHOTO_LAYOUT;
}
