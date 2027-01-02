import vinextHandler from "vinext/server/fetch-handler";
import { runForgetting, forgetOldActions } from "./lib/admin-record";
import { APP_RELEASE } from "./lib/app-release";
import { DEV_SERVER } from "./lib/dev-server";
import type { DiagnosticReport } from "./lib/diagnostics";
import type { Limiter } from "./lib/diagnostics-limit";
import { liveRelay } from "./lib/diagnostics-relay";
import { reportFromJob, withDiagnostics } from "./lib/diagnostics-server";
import type { CloudflareEnv } from "./lib/env";
import { erasureWorld, runErasure } from "./lib/photo-erasure";
import { runStrayTidy, strayWorld } from "./lib/stray-files";
import { withSecurityHeaders } from "./lib/security-headers";
import { withServerTiming } from "./lib/server-timing";
import { canonicalRedirect } from "./lib/site-origin";
import { WATCH_SCHEDULE } from "./lib/timed-jobs";
import { countUnusual, runWatch } from "./lib/watch";
import { workerFile, type Assets } from "./lib/worker-files";

// Everything the framework's own entry exports stays exported, so the deployed worker is the same one plus one wrapper.
export * from "vinext/server/fetch-handler";

type WorkerEnv = { ASSETS: Assets; SERVER_TIMING?: string; SUPABASE_URL?: string; SENTRY_DSN?: string; DIAGNOSTICS_IN_ALL?: Limiter; REQUESTS_REFUSED?: Limiter; ALERTS?: Limiter };
// Passed through untouched, so it is typed by the one method the framework uses, with no need for the generated Cloudflare types.
type WorkerContext = { waitUntil: (promise: Promise<unknown>) => void };
type FetchHandler = { fetch: (request: Request, env: WorkerEnv, context: WorkerContext) => Promise<Response> };

const inner = vinextHandler as FetchHandler;

// Every request goes through the wrappers. One for another name of the site is sent to the real address, and one for a file of a
// worker that a page starts is answered from the build's files, before the framework sees it. The framework is given a one-time code
// for its scripts. Every answer carries the security headers and a Server-Timing header (names and durations only).
// A request that the server failed is reported to Sentry, unless the SENTRY_DSN secret is empty (lib/diagnostics-server.ts).
// Setting the SERVER_TIMING secret to "off" switches that one off, as it is on the live site (lib/production-deploy.ts).
export default {
  fetch(request: Request, env: WorkerEnv, context: WorkerContext): Promise<Response> {
    const timed = withServerTiming((timedRequest) => inner.fetch(timedRequest, env, context), {
      off: env.SERVER_TIMING === "off",
    });
    const handle = withSecurityHeaders(async (asked) => canonicalRedirect(new URL(asked.url)) ?? (await workerFile(asked, env.ASSETS)) ?? timed(asked), {
      supabaseUrl: env.SUPABASE_URL,
      devServer: DEV_SERVER,
    });
    const watched = withDiagnostics(handle, {
      relay: liveRelay(env.SENTRY_DSN),
      limiter: env.DIAGNOSTICS_IN_ALL,
      keepGoing: (work) => context.waitUntil(work),
      release: APP_RELEASE,
      refusals: { counter: env.REQUESTS_REFUSED, alerts: env.ALERTS },
    });
    return watched(request);
  },
  // With no request, by the timers in cloudflare.config.ts. Once an hour: what was unusual is told. Once a day: the files of photographs removed a while ago are erased, files
  // that belong to no photograph are tidied up, and old lines of the admin record are forgotten. Each reports for itself, so one that fails never stops the others.
  async scheduled(when: { cron: string }, env: CloudflareEnv): Promise<void> {
    const report = (what: DiagnosticReport) => reportFromJob(what, { relay: liveRelay(env.SENTRY_DSN), release: APP_RELEASE });
    if (when.cron === WATCH_SCHEDULE) return runWatch(countUnusual(env), report);
    await Promise.all([runErasure(erasureWorld(env), report), runForgetting(forgetOldActions(env), report), runStrayTidy(strayWorld(env), report)]);
  },
};
