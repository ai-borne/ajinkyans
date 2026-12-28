import { AsyncLocalStorage } from "node:async_hooks";
import { createStackParser } from "@sentry/core";
import { nodeStackLineParser } from "@sentry/core/server";
import type { DiagnosticStep } from "@ajinkyans/core/diagnostics";
import { REFUSALS_ALERT } from "./alert-limits";
import type { DiagnosticReport } from "./diagnostics";
import { diagnosticEvent, isNoFault } from "./diagnostics-event";
import { hasRoom, isUnusual, type AlertCounters, type Limiter } from "./diagnostics-limit";
import type { Relay } from "./diagnostics-relay";

// The server's side of the diagnostics. worker.ts wraps every request in it. A request is reported at most once: the first to say what
// went wrong knows most, and an answer of 500 or more that nobody has explained is reported as such.

type Tell = (report: DiagnosticReport) => void;
type Handler = (request: Request) => Promise<Response>;
type World = { relay: Relay | null; limiter: Limiter | undefined; keepGoing: (work: Promise<unknown>) => void; release: string; refusals?: AlertCounters };

const FIRST_SERVER_ERROR = 500;
// No sign-in, no right to it, too fast: the answers somebody gets who is trying what they may not.
const REFUSED: readonly number[] = [401, 403, 429];
const EVERYBODY = "server";
const parser = createStackParser(nodeStackLineParser());
const requests = new AsyncLocalStorage<Tell>();

/** For a route that has an ordinary answer for a failure nobody should have. Outside a request, and with the reports off, it does nothing. */
export const reportServerError: Tell = (report) => requests.getStore()?.(report);

const STEPS: Readonly<Record<string, DiagnosticStep>> = { render: "page", route: "route", action: "route", proxy: "middleware" };

/** For what a page or a route threw (instrumentation.ts). `routePath` is the route's pattern, with no id in it. */
export function reportThrown(error: unknown, { routePath, routeType }: { routePath: string; routeType: string }): void {
  reportServerError({ area: "server", step: STEPS[routeType], error, route: routePath });
}

/** For a timed job, which has no request and no visitor. */
export async function reportFromJob(report: DiagnosticReport, { relay, release }: Pick<World, "relay" | "release">): Promise<void> {
  await relay?.send(diagnosticEvent(report, { release, crumbs: [], side: "server", parser }));
}

export function withDiagnostics(handler: Handler, { relay, limiter, keepGoing, release, refusals }: World): Handler {
  if (!relay) return handler;
  return (request) => {
    let told = false;
    const tell: Tell = (report) => {
      if (told || isNoFault(report.error)) return;
      told = true;
      const event = diagnosticEvent(report, { release, crumbs: [], side: "server", parser });
      keepGoing(hasRoom(limiter, EVERYBODY).then((room) => (room ? relay.send(event) : undefined)));
    };
    return requests.run(tell, async () => {
      const route = new URL(request.url).pathname;
      try {
        const response = await handler(request);
        if (response.status >= FIRST_SERVER_ERROR) tell({ area: "server", status: response.status, route });
        if (refusals && REFUSED.includes(response.status)) {
          keepGoing(isUnusual(refusals, EVERYBODY, "refusals").then((many) => (many ? tell({ area: "refusals", count: REFUSALS_ALERT }) : undefined)));
        }
        return response;
      } catch (error) {
        tell({ area: "server", error, route });
        throw error;
      }
    });
  };
}
