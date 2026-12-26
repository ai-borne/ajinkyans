import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import type { Diagnostics, DiagnosticReport } from "./diagnostics";

// On every page from its first moment, so it is kept very small: it listens, and downloads the rest (lib/diagnostics-sentry.ts) only
// once something has broken.

export type Trail = { release?: string; crumbs: NonNullable<DiagnosticEvent["breadcrumbs"]> };
export type Sender = { send: (report: DiagnosticReport, trail: Trail) => void };
type World = { page: Pick<EventTarget, "addEventListener">; log: Pick<Console, "error">; load: () => Promise<Sender>; release?: string };

export function webDiagnostics({ page, log, load, release }: World): Diagnostics {
  const crumbs: Trail["crumbs"] = [];
  const report = (told: DiagnosticReport) => {
    const trail = { release, crumbs: [...crumbs] };
    // With no line there is no code to fetch and nobody to tell. That is not one more thing to report.
    load().then(({ send }) => send(told, trail)).catch(() => undefined);
  };
  return {
    report,
    crumb: (category) => void crumbs.push({ category, timestamp: Date.now() / 1000 }),
    setRelease: (name) => void (release = name),
    watch() {
      // No error comes with a warning about the layout, or with a fault in another site's script.
      page.addEventListener("error", (event) => {
        const { error } = event as ErrorEvent;
        if (error) report({ area: "screen", error });
      });
      page.addEventListener("unhandledrejection", (event) => report({ area: "promise", error: (event as PromiseRejectionEvent).reason }));
      // A screen that breaks is caught by the framework, which shows a page for it and tells only the console.
      const write = log.error;
      log.error = (...words) => {
        const [error] = words as unknown[];
        if (error instanceof Error) report({ area: "screen", error });
        write.apply(log, words);
      };
    },
  };
}

const nobody = () => undefined;
const none: Diagnostics = { report: nobody, crumb: nobody, setRelease: nobody, watch: nobody };

let page: Diagnostics | undefined;
/** One for the whole page. The server puts the version on the html element, so that no script changes with it. */
export const browserDiagnostics = (): Diagnostics =>
  typeof window === "undefined"
    ? none
    : (page ??= webDiagnostics({ page: window, log: console, load: () => import("./diagnostics-sentry"), release: document.documentElement.dataset.release }));
