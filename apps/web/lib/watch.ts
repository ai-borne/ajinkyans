import { REMOVALS_ALERT } from "@ajinkyans/core";
import type { DiagnosticReport } from "./diagnostics";
import type { CloudflareEnv } from "./env";
import { createServiceClient } from "./service-client";

// Once an hour the database is asked for three counts of the last hour, and Sunil hears of those that are unusual. The database gives
// numbers alone, so there is nobody to name. Who it was is in the record of admin actions (docs/runbooks/admin-actions.md).

export type Unusual = { new_admins: number; most_removals: number; fast_readers: number };

export function unusualReports({ new_admins, most_removals, fast_readers }: Unusual): DiagnosticReport[] {
  return [
    ...(new_admins > 0 ? [{ area: "newAdmin", count: new_admins } as const] : []),
    ...(most_removals >= REMOVALS_ALERT ? [{ area: "removals", count: most_removals } as const] : []),
    // The database counts the members who came to the number of pages in READING_PACE.alert.
    ...(fast_readers > 0 ? [{ area: "reading", count: fast_readers } as const] : []),
  ];
}

export const runWatch = (count: () => Promise<Unusual>, report: (what: DiagnosticReport) => Promise<void>): Promise<void> =>
  count()
    .then((counts) => Promise.all(unusualReports(counts).map(report)))
    .then(
      () => undefined,
      (error: unknown) => report({ area: "watch", error, code: (error as { code?: string } | null)?.code }),
    );

/** The real piece. */
export const countUnusual = (env: CloudflareEnv) => async (): Promise<Unusual> => {
  const { data, error } = await createServiceClient(env).rpc("unusual_activity").single();
  if (error) throw error;
  return data;
};
