import type { LeaveGuard } from "./leave-guard";
import { stepBack } from "./step-back";

/** The part of the browser's window the guard uses. */
export type GuardedPage = Pick<Window, "history" | "location" | "addEventListener">;

// What the guard writes into the browser's history: a marker, and nothing of what was typed.
const MARKER = "unsaved";
const isMarked = (state: unknown): boolean => typeof state === "object" && state !== null && (state as Record<string, unknown>)[MARKER] === true;

type Press = Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;
// Only a plain press opens a link in this page. Any other opens it beside, and this page stays.
const isPlain = ({ button, metaKey, ctrlKey, shiftKey, altKey }: Press): boolean => !button && !metaKey && !ctrlKey && !shiftKey && !altKey;

/** The address in this app that a press leads to, or null when the page stays, or when the browser will ask by itself (beforeunload). */
function leadsTo(event: MouseEvent, { origin, pathname }: Location): string | null {
  const link = isPlain(event) ? (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]") : null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const to = new URL(link.href);
  // A path that starts with two slashes names another site once it stands alone.
  const inApp = to.origin === origin && !to.pathname.startsWith("//");
  return inApp && to.pathname !== pathname ? `${to.pathname}${to.search}${to.hash}` : null;
}

/**
 * The website's guard. A browser cannot be told to refuse Back, so the first change adds a step to its history, on the same page,
 * and Back then takes only that one off. The step stays there after a save, since going back while somebody types could lose
 * their place; it is passed over by itself when it is met with nothing unsaved.
 */
export function webLeaveGuard(page: () => GuardedPage = () => window, back: () => void = stepBack): LeaveGuard {
  // Whether the member stands on the added step, so the next one back only takes it off.
  let onMarker = false;
  let held = true;
  return {
    letGo() {
      held = false;
    },
    arm() {
      const { history } = page();
      if (!isMarked(history.state)) {
        // This is the page's own step, and Back to it must not move the page: Safari would put it where it last stood, often the top.
        const restoring = history.scrollRestoration;
        history.scrollRestoration = "manual";
        history.pushState({ [MARKER]: true }, "");
        history.scrollRestoration = restoring;
      }
      onMarker = true;
    },
    watch({ unsaved, stopped }) {
      const watching = new AbortController();
      const { signal } = watching;
      const onPopState = () => {
        // Where the page is now, and not where this event took it: the screen may have put its stop back already.
        const here = isMarked(page().history.state);
        const cameOff = onMarker && !here;
        onMarker = here;
        if (!cameOff) return;
        if (held && unsaved()) stopped(null);
        else back();
      };
      const onClick = (event: MouseEvent) => {
        const to = held && unsaved() ? leadsTo(event, page().location) : null;
        if (to === null) return;
        event.preventDefault();
        event.stopPropagation();
        stopped(to);
      };
      const onUnload = (event: BeforeUnloadEvent) => {
        if (held && unsaved()) event.preventDefault();
      };
      onMarker = isMarked(page().history.state);
      page().addEventListener("popstate", onPopState, { signal });
      // Before the app's own links hear of it (capture), so none of them has begun to go.
      page().addEventListener("click", onClick, { capture: true, signal });
      page().addEventListener("beforeunload", onUnload, { signal });
      return () => watching.abort();
    },
  };
}
