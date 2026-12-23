// While a tab is on screen the browser fetches its placeholder (loading.tsx) ahead of the tap. The framework marks that
// request, and never runs the page for it. There is nothing about a member in a placeholder, so nobody is looked up for one.
// Anyone can send the marker, so it may only ever leave something out: what a page shows is decided by the page's own check.
const MARKER = { name: "x-vinext-rsc-render-mode", value: "prefetch-loading-shell" } as const;

export const asksOnlyForPlaceholder = (asked: Pick<Headers, "get">): boolean => asked.get(MARKER.name) === MARKER.value;

// A browser says so itself when it opens a page by its address, and a page's script cannot claim it. A tap inside the app is
// not that: the app may still hold the list it wants, so the server does not read it again. An older browser that says
// nothing is treated like a tap. This, too, may only ever leave something out.
const WHOLE_PAGE = { name: "sec-fetch-dest", value: "document" } as const;

export const asksForWholePage = (asked: Pick<Headers, "get">): boolean => asked.get(WHOLE_PAGE.name) === WHOLE_PAGE.value;
