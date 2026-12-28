// Sends Sentry one test alert of each kind, to see that they arrive and that Sentry writes about them. They carry the number 1, the
// release "alert-test" and nothing else.
//
//   pnpm --filter web try:alerts
//
// Sentry's address comes from .dev.vars and is not printed. What each alert means: docs/runbooks/diagnostics.md.
import { DIAGNOSTIC_ALERTS, type DiagnosticAlert } from "@ajinkyans/core/diagnostics";
import { sentryRelay } from "../lib/diagnostics-relay";
import { reportFromJob } from "../lib/diagnostics-server";
import { readEnvFile, stop } from "./deploy-steps";

const relay = sentryRelay(readEnvFile(".dev.vars").SENTRY_DSN);
if (!relay) stop(["SENTRY_DSN is missing from apps/web/.dev.vars, or is not an address of Sentry's."]);

for (const area of Object.keys(DIAGNOSTIC_ALERTS) as DiagnosticAlert[]) {
  await reportFromJob({ area, count: 1 }, { relay, release: "alert-test" });
  console.log(`Sent: ${DIAGNOSTIC_ALERTS[area]}`);
}
console.log("Look in Sentry within a minute, then choose Resolve for each.");
