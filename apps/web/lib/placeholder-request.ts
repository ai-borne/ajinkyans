// While a tab is on screen the browser fetches its placeholder (loading.tsx) ahead of the tap. The framework marks that
// request, and never runs the page for it. There is nothing about a member in a placeholder, so nobody is looked up for one.
// Anyone can send the marker, so it may only ever leave something out: what a page shows is decided by the page's own check.
const MARKER = { name: "x-vinext-rsc-render-mode", value: "prefetch-loading-shell" } as const;

export const asksOnlyForPlaceholder = (asked: Pick<Headers, "get">): boolean => asked.get(MARKER.name) === MARKER.value;
