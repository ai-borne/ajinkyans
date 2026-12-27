import type { DiagnosticReport } from "./diagnostics";

// Is the weekly copy of the database still being made? GitHub makes it (.github/workflows/backup.yml) and cannot tell when it does not run
// at all. So the hourly program looks (vault/worker.ts). It only reads the list of files. Settings of the bucket: docs/runbooks/restore-database.md.

const DAY_MS = 86_400_000;

export const BACKUPS = {
  folder: "weekly/",
  /** A week, and a day for GitHub to be late in. */
  lateDays: 8,
  /** Cloudflare's lock and lifecycle rule on the bucket. They are set by hand. */
  lockDays: 30,
  keptDays: 35,
} as const;

export type BackupsBucket = { list: (which: { prefix: string }) => Promise<{ objects: { uploaded: Date }[] }> };

/** What somebody should hear about. It never throws, so that the photographs are copied whatever it finds. */
export async function backupFaults(backups: BackupsBucket, now: number): Promise<DiagnosticReport[]> {
  try {
    const { objects } = await backups.list({ prefix: BACKUPS.folder });
    const newest = Math.max(...objects.map(({ uploaded }) => uploaded.getTime()));
    return now - newest > BACKUPS.lateDays * DAY_MS ? [{ area: "backup", step: "late" }] : [];
  } catch (error) {
    return [{ area: "backup", step: "list", error }];
  }
}
