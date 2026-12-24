import { DEFAULT_PHOTO_LAYOUT, parsePhotoLayout, type PhotoLayout } from "./photo-layout";
import type { PhotoLayoutStore } from "./photo-layout-store";

// The website's version of PhotoLayoutStore (lib/photo-layout-store.ts). It is a cookie, because the server reads it and draws the right
// layout from the start: the other one never flashes.

export const PHOTO_LAYOUT_COOKIE = "aj_layout";
export const PHOTO_LAYOUT_SECONDS = 365 * 24 * 60 * 60;

/** The part of the browser's page this needs, so a test can hand in a stand-in. */
type CookiePage = { cookie: string; location: { protocol: string } };

/** The choice in a set of cookies: a browser's own, or the ones that came with a request. */
export const readLayoutCookie = (valueOf: (name: string) => string | undefined): PhotoLayout => parsePhotoLayout(valueOf(PHOTO_LAYOUT_COOKIE));

export function cookieLayoutStore(page: CookiePage): PhotoLayoutStore {
  const valueOf = (name: string) =>
    page.cookie
      .split("; ")
      .find((pair) => pair.startsWith(`${name}=`))
      ?.slice(name.length + 1);
  return {
    read: async () => readLayoutCookie(valueOf),
    // The grid is kept as no cookie at all.
    write: async (layout) => {
      const kept = layout !== DEFAULT_PHOTO_LAYOUT;
      const parts = [`${PHOTO_LAYOUT_COOKIE}=${kept ? layout : ""}`, "path=/", `max-age=${kept ? PHOTO_LAYOUT_SECONDS : 0}`, "samesite=lax"];
      if (page.location.protocol === "https:") parts.push("secure");
      page.cookie = parts.join("; ");
    },
  };
}

/** Without a page, as on the server, nothing is kept. The server reads the choice in lib/photo-layout-server.ts. */
const nowhere: PhotoLayoutStore = { read: async () => DEFAULT_PHOTO_LAYOUT, write: async () => undefined };

export const browserLayoutStore = (): PhotoLayoutStore => (typeof document === "undefined" ? nowhere : cookieLayoutStore(document));
