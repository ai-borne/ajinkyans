import { APP_RELEASE } from "../lib/app-release";
import type { BackupsBucket } from "../lib/backup-watch";
import { liveRelay, sentryCheckIn } from "../lib/diagnostics-relay";
import { reportFromJob } from "../lib/diagnostics-server";
import type { LiveBucket, VaultBucket } from "../lib/photo-vault";
import { VAULT_JOB } from "../lib/timed-jobs";
import { runVaultJob } from "../lib/vault-job";

type VaultEnv = { PHOTOS_BUCKET: LiveBucket; VAULT_BUCKET: VaultBucket; BACKUPS_BUCKET: BackupsBucket; SENTRY_DSN?: string };

// It answers no request: there is only the timer (cloudflare.config.ts beside this).
export default {
  scheduled(_when: unknown, env: VaultEnv): Promise<void> {
    return runVaultJob({
      photos: env.PHOTOS_BUCKET,
      vault: env.VAULT_BUCKET,
      backups: env.BACKUPS_BUCKET,
      clock: Date.now,
      report: (what) => reportFromJob(what, { relay: liveRelay(env.SENTRY_DSN), release: APP_RELEASE }),
      checkIn: () => sentryCheckIn(env.SENTRY_DSN, VAULT_JOB),
    });
  },
};
