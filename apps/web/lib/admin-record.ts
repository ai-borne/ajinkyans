import type { DiagnosticReport } from "./diagnostics";
import type { CloudflareEnv } from "./env";
import { createServiceClient } from "./service-client";

// Once a day the database is asked to forget the lines of the admin record that are old enough. Which ones those are is the database's to
// say (forget_old_admin_actions), and it takes a bounded number at a time: what is left goes tomorrow.

export const runForgetting = (forget: () => Promise<void>, report: (what: DiagnosticReport) => Promise<void>): Promise<void> =>
  forget().catch((error: unknown) => report({ area: "record", step: "erase", error, code: (error as { code?: string } | null)?.code }));

/** The real piece. */
export const forgetOldActions = (env: CloudflareEnv) => async (): Promise<void> => {
  const { error } = await createServiceClient(env).rpc("forget_old_admin_actions");
  if (error) throw error;
};
