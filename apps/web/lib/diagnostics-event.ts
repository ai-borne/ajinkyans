import { DIAGNOSTIC_FAILURES, LOCAL_RELEASE, cleanDiagnosticEvent, type DiagnosticArea, type DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { createEnvelope, exceptionFromError, serializeEnvelope, uuid4, type EventEnvelope, type StackParser } from "@sentry/core";
import type { DiagnosticReport } from "./diagnostics";
import type { Trail } from "./diagnostics-web";

// Makes a report, in the browser and on the server alike. Sentry's own code reads the error and writes the parcel; what is in it is
// ours to say (packages/core/src/diagnostics.ts).

// The member left, so a request was called off. And the framework throws these to itself, to go to another page or to say there is none.
const CALLED_OFF = "AbortError";
const FRAMEWORK_SIGNAL = /^NEXT_/;

/** Whether what was thrown is no fault at all. */
export const isNoFault = (error: unknown): boolean =>
  error instanceof Error && (error.name === CALLED_OFF || ("digest" in error && FRAMEWORK_SIGNAL.test(String(error.digest))));

const UNCAUGHT: readonly DiagnosticArea[] = ["screen", "promise"];

export function diagnosticEvent(
  { area, error, ...facts }: DiagnosticReport,
  { release = LOCAL_RELEASE, crumbs, side, parser }: Trail & { side: "browser" | "server"; parser: StackParser },
): DiagnosticEvent {
  const thrown = error instanceof Error ? [exceptionFromError(parser, error)] : [];
  // Sentry files a report under the last. An error nobody caught is its own headline. Otherwise it is what failed because of it.
  const filed = UNCAUGHT.includes(area) && thrown.length > 0 ? [] : [{ type: DIAGNOSTIC_FAILURES[area] }];
  return cleanDiagnosticEvent({
    event_id: uuid4(),
    timestamp: Date.now() / 1000,
    platform: "javascript",
    level: "error",
    release,
    tags: { area, side, ...facts },
    exception: { values: [...thrown, ...filed] },
    breadcrumbs: crumbs,
  });
}

export const ENVELOPE_TYPE = "application/x-sentry-envelope";

/** The parcel Sentry takes a report in. */
export function envelopeOf(event: DiagnosticEvent): string {
  const envelope = createEnvelope<EventEnvelope>({ event_id: event.event_id, sent_at: new Date().toISOString() }, [[{ type: "event" }, event]]);
  // It is made of bytes only when a file goes with it.
  return serializeEnvelope(envelope) as string;
}
