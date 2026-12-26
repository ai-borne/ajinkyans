import { DIAGNOSTIC_LIMITS, isOurs, type DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { defaultStackParser } from "@sentry/browser";
import { ENVELOPE_TYPE, diagnosticEvent, envelopeOf, isNoFault } from "./diagnostics-event";
import type { Sender } from "./diagnostics-web";

// The part of the browser's diagnostics that is downloaded once something has broken. It sends to our own address, which cleans the
// report again and passes it on (lib/diagnostics-relay.ts), so the page talks to no other site and the report carries no cookie.

/** app/api/v1/diagnostics/route.ts */
export const DIAGNOSTICS_PATH = "/api/v1/diagnostics";

/** Whether it broke in our code. A browser extension runs in our pages too, and its faults are not ours to mend. */
function isAboutUs({ tags, exception }: DiagnosticEvent): boolean {
  if (tags.area !== "screen" && tags.area !== "promise") return true;
  const frames = exception.values.flatMap(({ stacktrace }) => stacktrace?.frames ?? []);
  return frames.length === 0 || frames.some(({ filename }) => isOurs(filename));
}

export function sentrySender({ post, random }: { post: (body: string) => void; random: () => number }): Sender["send"] {
  const told = new Set<string>();
  return (report, trail) => {
    if (isNoFault(report.error) || told.size >= DIAGNOSTIC_LIMITS.perPage) return;
    const event = diagnosticEvent(report, { ...trail, side: "browser", parser: defaultStackParser });
    const fault = JSON.stringify([event.tags, event.exception]);
    if (told.has(fault) || !isAboutUs(event)) return;
    told.add(fault);
    if (random() < DIAGNOSTIC_LIMITS.share) post(envelopeOf(event));
  };
}

const postToUs = (body: string) =>
  // It is finished even if the member closes the page.
  void fetch(DIAGNOSTICS_PATH, { method: "POST", headers: { "content-type": ENVELOPE_TYPE }, body, credentials: "omit", keepalive: true }).catch(() => undefined);

export const send = sentrySender({ post: postToUs, random: Math.random });
