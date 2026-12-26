import vinextHandler from "vinext/server/fetch-handler";
import { DEV_SERVER } from "./lib/dev-server";
import { withSecurityHeaders } from "./lib/security-headers";
import { withServerTiming } from "./lib/server-timing";
import { canonicalRedirect } from "./lib/site-origin";

// Everything the framework's own entry exports stays exported, so the deployed worker is the same one plus one wrapper.
export * from "vinext/server/fetch-handler";

type WorkerEnv = { SERVER_TIMING?: string; SUPABASE_URL?: string };
// Passed through untouched, so it is typed by the one method the framework uses, with no need for the generated Cloudflare types.
type WorkerContext = { waitUntil: (promise: Promise<unknown>) => void };
type FetchHandler = { fetch: (request: Request, env: WorkerEnv, context: WorkerContext) => Promise<Response> };

const inner = vinextHandler as FetchHandler;

// Every request goes through the wrappers. One for another name of the site is sent to the real address before the framework
// sees it. The framework is given a one-time code for its scripts. Every answer carries the security headers and a
// Server-Timing header (names and durations only).
// Setting the SERVER_TIMING secret to "off" switches that one off, as it is on the live site (lib/production-deploy.ts).
export default {
  fetch(request: Request, env: WorkerEnv, context: WorkerContext): Promise<Response> {
    const timed = withServerTiming((timedRequest) => inner.fetch(timedRequest, env, context), {
      off: env.SERVER_TIMING === "off",
    });
    const handle = withSecurityHeaders(async (asked) => canonicalRedirect(new URL(asked.url)) ?? timed(asked), {
      supabaseUrl: env.SUPABASE_URL,
      devServer: DEV_SERVER,
    });
    return handle(request);
  },
};
