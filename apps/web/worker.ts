import vinextHandler from "vinext/server/fetch-handler";
import { withServerTiming } from "./lib/server-timing";

// Everything the framework's own entry exports stays exported, so the deployed worker is the same one plus one wrapper.
export * from "vinext/server/fetch-handler";

type WorkerEnv = { SERVER_TIMING?: string };
type FetchHandler = { fetch: (request: Request, env: WorkerEnv, context: ExecutionContext) => Promise<Response> };

const inner = vinextHandler as FetchHandler;

// Every request goes through the wrapper, so each response carries a Server-Timing header (names and durations only).
// Setting the SERVER_TIMING secret to "off" switches it off without a deploy of new code.
export default {
  fetch(request: Request, env: WorkerEnv, context: ExecutionContext): Promise<Response> {
    const handle = withServerTiming((timedRequest) => inner.fetch(timedRequest, env, context), {
      off: env.SERVER_TIMING === "off",
    });
    return handle(request);
  },
};
