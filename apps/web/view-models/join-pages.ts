import { PHOTO_PAGE_SIZE } from "@ajinkyans/core";

// A list read a page at a time: the next page goes after the ones already shown, and a photograph already shown is
// never shown again, whatever the server sends.
export function joinPages<T extends { id: string }>(earlier: readonly T[], page: readonly T[]): readonly T[] {
  if (earlier.length === 0) return page;
  const shown = new Set(earlier.map((item) => item.id));
  const joined = [...earlier];
  for (const item of page) {
    if (shown.has(item.id)) continue;
    shown.add(item.id);
    joined.push(item);
  }
  return joined;
}

// A short page is the last one; only a full page can have another after it.
export function hasMorePages(pageLength: number): boolean {
  return pageLength === PHOTO_PAGE_SIZE;
}

/** The last photograph of a page that can have another after it, which is where the next one starts. Nothing for a last page. */
export function lastBeforeMore<T>(page: readonly T[]): T | undefined {
  return hasMorePages(page.length) ? page[page.length - 1] : undefined;
}
