import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REMOVED_FOR_GOOD_DAYS } from "@ajinkyans/core";
import { BACKUPS, backupFaults, type BackupsBucket } from "./backup-watch.ts";

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 11, 28, 6);
const bucket = (...daysOld: number[]): BackupsBucket => ({
  list: async ({ prefix }) => ({ objects: prefix === BACKUPS.folder ? daysOld.map((days) => ({ uploaded: new Date(NOW - days * DAY_MS) })) : [] }),
});

describe("the weekly copy of the database", () => {
  it("is fine while the newest one is from this week, however many old ones there are, and in whatever order", async () => {
    assert.deepEqual(await backupFaults(bucket(27, 0.1, 20), NOW), []);
    assert.deepEqual(await backupFaults(bucket(7.4), NOW), [], "GitHub often starts it hours late");
  });

  it("is reported when a week was missed, before the clean-up can take the last good ones", async () => {
    assert.deepEqual(await backupFaults(bucket(BACKUPS.lateDays + 0.1, 15), NOW), [{ area: "backup", step: "late" }]);
    assert.ok(BACKUPS.lateDays * 2 < BACKUPS.lockDays && BACKUPS.lockDays < BACKUPS.keptDays);
  });

  it("leaves within the days the privacy page promises, counting a day for the clean-up to run", () => {
    assert.ok(BACKUPS.keptDays + 1 < REMOVED_FOR_GOOD_DAYS);
  });

  it("is reported when there is none at all", async () => {
    assert.deepEqual(await backupFaults(bucket(), NOW), [{ area: "backup", step: "late" }]);
  });

  it("is reported when the bucket cannot be read, and that stops nothing else", async () => {
    const error = new Error("storage");
    assert.deepEqual(await backupFaults({ list: () => Promise.reject(error) }, NOW), [{ area: "backup", step: "list", error }]);
  });
});
