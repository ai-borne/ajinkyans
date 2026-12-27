import { diagnosticEventSchema } from "@ajinkyans/core/diagnostic-schema";
import { LOCAL_RELEASE, cleanDiagnosticEvent, type DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { dsnFromString, getEnvelopeEndpointWithUrlEncodedAuth, parseEnvelope } from "@sentry/core";
import { APP_RELEASE } from "./app-release";
import { ENVELOPE_TYPE, envelopeOf } from "./diagnostics-event";

// The only way out to Sentry, for the server's own reports and for those of the browsers.

const SENTRY_HOST = /(?:^|\.)sentry\.io$/;
const PATIENCE_MS = 10_000;

export type Relay = { send: (event: DiagnosticEvent) => Promise<void> };

function sentryProject(dsn: string | undefined) {
  const project = dsn?.trim() ? dsnFromString(dsn.trim()) : undefined;
  return project && project.protocol === "https" && SENTRY_HOST.test(project.host) ? project : null;
}

/**
 * `dsn` is the project's address, from the SENTRY_DSN setting. With none, nothing is sent and nothing else changes: that is how to switch
 * the reports off. The address a report names itself is never used, so nobody can have us send anything anywhere else.
 */
export function sentryRelay(dsn: string | undefined, ask: typeof fetch = fetch): Relay | null {
  const project = sentryProject(dsn);
  if (!project) return null;
  const address = getEnvelopeEndpointWithUrlEncodedAuth(project);
  return {
    async send(event) {
      const body = envelopeOf(cleanDiagnosticEvent(event));
      // Telling of a fault must never become one.
      await ask(address, { method: "POST", headers: { "content-type": ENVELOPE_TYPE }, body, redirect: "manual", signal: AbortSignal.timeout(PATIENCE_MS) }).catch(() => undefined);
    },
  };
}

/** Tells Sentry that a timed job has run. It writes when the job has not been heard of for a while, so a job that stops is noticed. */
export async function sentryCheckIn(dsn: string | undefined, job: { name: string; schedule: string }, ask: typeof fetch = fetch): Promise<void> {
  const project = sentryProject(dsn);
  if (!project) return;
  const body = JSON.stringify({
    status: "ok",
    monitor_config: { schedule: { type: "crontab", value: job.schedule }, timezone: "UTC", checkin_margin: 30, failure_issue_threshold: 3, recovery_threshold: 1 },
  });
  const address = `https://${project.host}/api/${project.projectId}/cron/${job.name}/${project.publicKey}/`;
  await ask(address, { method: "POST", headers: { "content-type": "application/json" }, body, redirect: "manual", signal: AbortSignal.timeout(PATIENCE_MS) }).catch(() => undefined);
}

/** What the site uses. Only what a deploy made sends anything: a person's own computer has the setting too, for the deploy to read. */
export const liveRelay = (dsn: string | undefined, release: string = APP_RELEASE): Relay | null => (release === LOCAL_RELEASE ? null : sentryRelay(dsn));

/** The error in a parcel that was sent to us, or nothing: for junk, for more than one, and for anything Sentry takes that is not an error. */
export function readEnvelope(body: string): DiagnosticEvent | null {
  try {
    const [, items] = parseEnvelope(body);
    const [item, ...others] = items;
    if (!item || others.length > 0 || item[0].type !== "event") return null;
    return diagnosticEventSchema.safeParse(item[1]).data ?? null;
  } catch {
    return null;
  }
}
