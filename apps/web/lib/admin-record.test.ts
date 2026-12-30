import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runForgetting } from "./admin-record.ts";

describe("forgetting old lines of the admin record", () => {
  it("reports a day that failed, by its code, and never throws", async () => {
    const fault = Object.assign(new Error("refused"), { code: "42501" });
    const told: unknown[] = [];
    await runForgetting(async () => Promise.reject(fault), async (report) => void told.push(report));
    assert.deepEqual(told, [{ area: "record", step: "erase", error: fault, code: "42501" }]);
  });

  it("says nothing of a day that went well", async () => {
    await runForgetting(async () => undefined, async () => assert.fail("nothing went wrong"));
  });

  it("runs with the daily job, beside the erasing of photographs", () => {
    const worker = readFileSync(new URL("../worker.ts", import.meta.url), "utf8");
    assert.match(worker, /Promise\.all\(\[runErasure\(erasureWorld\(env\), report\), runForgetting\(forgetOldActions\(env\), report\), runStrayTidy\(strayWorld\(env\), report\)\]\)/);
  });
});
