/** How long a message about an upload stays: long enough to read it and to press one of its buttons. */
export const UPLOAD_NEWS_SHOWN_MS = 10_000;

/**
 * Where a message about how an upload went comes: at the bottom, because the new photographs are at the top of the page. While the upload
 * sheet is open its button is at the bottom, so then it comes at the top with all other messages (components/providers.tsx).
 */
export const uploadMessagePlace = (sheetOpen: boolean): { position?: "bottom-center" } => (sheetOpen ? {} : { position: "bottom-center" });
