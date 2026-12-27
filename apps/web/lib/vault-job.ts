import { backupFaults, type BackupsBucket } from "./backup-watch";
import type { DiagnosticReport } from "./diagnostics";
import { fillVault, vaultFaults, type LiveBucket, type VaultBucket } from "./photo-vault";

export type VaultJob = {
  photos: LiveBucket;
  vault: VaultBucket;
  backups: BackupsBucket;
  clock: () => number;
  report: (what: DiagnosticReport) => Promise<void>;
  /** Tells that the round ran to its end, whatever it found. When this stops coming, Sentry writes. */
  checkIn: () => Promise<void>;
};

/** One round. It never throws: what went wrong is reported. */
export async function runVaultJob({ photos, vault, backups, clock, report, checkIn }: VaultJob): Promise<void> {
  for (const fault of await backupFaults(backups, clock())) await report(fault);
  try {
    const round = await fillVault({ photos, vault, now: clock(), clock });
    // Numbers only. They are in the program's own log at Cloudflare.
    console.log(JSON.stringify({ copied: round.copied, failed: round.failed, inSet: round.inSet, gone: round.gone, unfinished: round.unfinished }));
    for (const fault of vaultFaults(round)) await report(fault);
    await checkIn();
  } catch (error) {
    await report({ area: "vault", step: "list", error });
  }
}
