import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DIAGNOSTIC_ALERTS } from "@ajinkyans/core/diagnostics";
import { READING_PACE, REMOVALS_ALERT } from "@ajinkyans/core";
import config from "../cloudflare.config.ts";
import { OPENED_ALERT, REFUSALS_ALERT } from "./alert-limits.ts";
import { ERASURE_SCHEDULE, VAULT_JOB, WATCH_SCHEDULE } from "./timed-jobs.ts";
import { runWatch, unusualReports } from "./watch.ts";

const calm = { new_admins: 0, most_removals: 0, fast_readers: 0 };

describe("what is told of the last hour", () => {
  it("is nothing when nothing was unusual, up to the last removal before the number", () => {
    assert.deepEqual(unusualReports(calm), []);
    assert.deepEqual(unusualReports({ ...calm, most_removals: REMOVALS_ALERT - 1 }), []);
  });

  it("is every new admin, many removals by one person, and members who read very fast, each in a number", () => {
    assert.deepEqual(unusualReports({ new_admins: 1, most_removals: REMOVALS_ALERT, fast_readers: 2 }), [
      { area: "newAdmin", count: 1 },
      { area: "removals", count: REMOVALS_ALERT },
      { area: "reading", count: 2 },
    ]);
  });

  it("is that nobody could look, when the database did not answer", async () => {
    const fault = Object.assign(new Error("refused"), { code: "42883" });
    const told: unknown[] = [];
    await runWatch(async () => Promise.reject(fault), async (report) => void told.push(report));
    assert.deepEqual(told, [{ area: "watch", error: fault, code: "42883" }]);
  });
});

describe("the hourly look", () => {
  const worker = readFileSync(new URL("../worker.ts", import.meta.url), "utf8");

  it("has a timer of its own, away from the other jobs' minutes, and does nothing else then", () => {
    assert.deepEqual((config.worker as unknown as { triggers: unknown[] }).triggers, [ERASURE_SCHEDULE, WATCH_SCHEDULE].map((schedule) => ({ type: "scheduled", schedule })));
    assert.match(WATCH_SCHEDULE, /^\d+ \* \* \* \*$/);
    assert.equal(new Set([ERASURE_SCHEDULE, WATCH_SCHEDULE, VAULT_JOB.schedule].map((schedule) => schedule.split(" ")[0])).size, 3);
    assert.match(worker, /if \(when\.cron === WATCH_SCHEDULE\) return runWatch\(countUnusual\(env\), report\);/);
  });

  it("is explained in the runbook with the numbers the code has", () => {
    const page = readFileSync(new URL("../../../docs/runbooks/diagnostics.md", import.meta.url), "utf8");
    for (const words of [`${REMOVALS_ALERT} photographs`, `${READING_PACE.alert} pages`, `${READING_PACE.limit} pages`, `${OPENED_ALERT} large photographs`, `${REFUSALS_ALERT} requests`, ...Object.values(DIAGNOSTIC_ALERTS)]) assert.ok(page.includes(words), words);
  });
});
