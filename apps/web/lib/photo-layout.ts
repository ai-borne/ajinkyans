// How a list of photographs is laid out: squares in a grid, or one whole photograph after another. The choice is kept in a
// cookie, because the server reads it and draws the right layout from the start: the other one never flashes. It says nothing
// about who is looking. The web version is here; an app would keep the same word in its own settings.

export const PHOTO_LAYOUTS = ["grid", "single"] as const;
export type PhotoLayout = (typeof PHOTO_LAYOUTS)[number];

export const DEFAULT_PHOTO_LAYOUT: PhotoLayout = "grid";
export const PHOTO_LAYOUT_COOKIE = "aj_layout";
export const PHOTO_LAYOUT_SECONDS = 365 * 24 * 60 * 60;

/** The part of the browser's page that saving needs, so a test can hand in a stand-in. */
type CookiePage = { cookie: string; location: { protocol: string } };

const browserPage = (): CookiePage | null => (typeof document === "undefined" ? null : document);

// Anybody can write anything in a cookie, so whatever is not one of the two known words is the grid.
export function parsePhotoLayout(value: unknown): PhotoLayout {
  return PHOTO_LAYOUTS.find((layout) => layout === value) ?? DEFAULT_PHOTO_LAYOUT;
}

/** Keeps the choice for the next visit. The grid is kept as no cookie at all. */
export function savePhotoLayout(layout: PhotoLayout, page: CookiePage | null = browserPage()): void {
  if (!page) return;
  const kept = layout !== DEFAULT_PHOTO_LAYOUT;
  const parts = [`${PHOTO_LAYOUT_COOKIE}=${kept ? layout : ""}`, "path=/", `max-age=${kept ? PHOTO_LAYOUT_SECONDS : 0}`, "samesite=lax"];
  if (page.location.protocol === "https:") parts.push("secure");
  page.cookie = parts.join("; ");
}
