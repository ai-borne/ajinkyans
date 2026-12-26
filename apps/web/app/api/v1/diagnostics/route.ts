import { hashIp } from "@ajinkyans/core";
import { receiveReport } from "@/lib/diagnostics-endpoint";
import { liveRelay } from "@/lib/diagnostics-relay";
import { afterResponse, workerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http";

/** Where browsers send their error reports (lib/diagnostics-sentry.ts). It needs no sign-in and never looks at one. */
export async function POST(request: Request) {
  const env = workerEnv();
  return receiveReport(request, {
    relay: liveRelay(env.SENTRY_DSN),
    perAddress: env.DIAGNOSTICS_PER_ADDRESS,
    inAll: env.DIAGNOSTICS_IN_ALL,
    visitor: async () => (env.IP_HASH_SALT ? hashIp(clientIp(request), env.IP_HASH_SALT) : null),
    keepGoing: afterResponse,
  });
}
