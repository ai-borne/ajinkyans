import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { PHOTO_COPY_DAYS, REMOVED_FOR_GOOD_DAYS, REMOVED_PHOTO_DAYS, TAKEN_DOWN_PHOTO_DAYS } from "@ajinkyans/core";
import site from "../cloudflare.config.ts";
import vaultConfig from "../vault/cloudflare.config.ts";
import { fakeBucket } from "./photo-vault-fixtures.ts";
import { appSourceFiles } from "./source-files.ts";
import { ERASURE_SCHEDULE, VAULT_JOB } from "./timed-jobs.ts";
import { runVaultJob } from "./vault-job.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const NOW = Date.UTC(2026, 11, 28, 6);

function job() {
  const [live, vault] = [fakeBucket(), fakeBucket()];
  const did: string[] = [];
  const world = { backups: [{ uploaded: new Date(NOW) }] };
  live.add("photos/a/thumb.jpg");
  live.add("photos/b/thumb.jpg");
  const run = () =>
    runVaultJob({
      photos: live.bucket,
      vault: vault.bucket,
      backups: { list: async () => ({ objects: world.backups }) },
      clock: () => NOW,
      report: async ({ area, step }) => void did.push(`${area}:${step}`),
      checkIn: async () => void did.push("ran"),
    });
  return { live, vault, world, did, run };
}

describe("one hourly round", () => {
  it("copies, and tells Sentry only that it ran", async () => {
    const { vault, did, run } = job();
    await run();
    assert.deepEqual([did, vault.files.size], [["ran"], 2]);
  });

  it("reports a file that was not copied, and still says that it ran", async () => {
    const { live, did, run } = job();
    live.world.failing.add("photos/a/thumb.jpg");
    await run();
    assert.deepEqual(did, ["vault:copy", "ran"]);
  });

  it("also looks whether the weekly copy of the database is there, and copies the photographs all the same", async () => {
    const { vault, world, did, run } = job();
    world.backups = [];
    await run();
    assert.deepEqual([did, vault.files.size], [["backup:late", "ran"], 2]);
  });

  it("reports storage that cannot be read, never throws, and does not say that it ran", async () => {
    const { live, did, run } = job();
    live.bucket.list = async () => Promise.reject(new Error("storage"));
    await run();
    assert.deepEqual(did, ["vault:list"]);
  });
});

describe("who can reach the copies", () => {
  const vaultWorker = vaultConfig.worker as unknown as { name: string; domains?: unknown; workersDev: boolean; previewUrls: boolean; triggers: unknown[]; env: Record<string, { type: string; name?: string }> };

  it("the copying program alone: the site is not given the bucket and names it nowhere", () => {
    assert.equal(vaultWorker.env.VAULT_BUCKET?.name, "ajinkyans-photo-vault");
    assert.doesNotMatch(JSON.stringify(site), /vault/i);
    assert.deepEqual(appSourceFiles(root).map((path) => relative(root, path)).filter((path) => /VAULT_BUCKET|ajinkyans-photo-vault/.test(read(path))), []);
    assert.doesNotMatch(read("worker.ts"), /vault/i);
  });

  it("the copying program holds no key to the database and no secret but Sentry's address", () => {
    assert.deepEqual(Object.keys(vaultWorker.env).sort(), ["BACKUPS_BUCKET", "PHOTOS_BUCKET", "SENTRY_DSN", "VAULT_BUCKET"]);
    assert.notEqual(vaultWorker.name, site.worker.name);
  });

  it("nobody can call it: it has no address and answers no request", () => {
    assert.deepEqual([vaultWorker.domains, vaultWorker.workersDev, vaultWorker.previewUrls], [undefined, false, false]);
    assert.doesNotMatch(read("vault/worker.ts"), /fetch\s*\(/);
  });

  it("nothing in it deletes, so a mistake in it cannot either", () => {
    for (const path of ["vault/worker.ts", "lib/vault-job.ts", "lib/photo-vault.ts", "lib/backup-watch.ts"]) assert.doesNotMatch(read(path), /\.delete\(/, path);
  });
});

describe("the timers", () => {
  it("run the copies every hour and the erasing once a day, each in its own program", () => {
    assert.deepEqual(vaultWorker(), [{ type: "scheduled", schedule: VAULT_JOB.schedule }]);
    assert.deepEqual((site.worker as unknown as { triggers: unknown[] }).triggers[0], { type: "scheduled", schedule: ERASURE_SCHEDULE });
    assert.match(VAULT_JOB.schedule, /^\d+ \* \* \* \*$/);
    assert.match(ERASURE_SCHEDULE, /^\d+ \d+ \* \* \*$/);
  });
  const vaultWorker = () => (vaultConfig.worker as unknown as { triggers: unknown[] }).triggers;
});

describe("the runbook", () => {
  const page = read("../../docs/runbooks/photo-copies.md");
  it("gives the days, the names and the commands the code has", () => {
    for (const words of [`every file, ${PHOTO_COPY_DAYS} days`, `after ${PHOTO_COPY_DAYS} days`, `after ${REMOVED_PHOTO_DAYS} days`, `after ${TAKEN_DOWN_PHOTO_DAYS} days`, `within ${REMOVED_FOR_GOOD_DAYS} days`, VAULT_JOB.name, "restore:photos", "deploy:vault"])
      assert.ok(page.includes(words), words);
    assert.ok(page.includes(`at ${VAULT_JOB.schedule.split(" ")[0]} minutes past every hour`));
  });
});
