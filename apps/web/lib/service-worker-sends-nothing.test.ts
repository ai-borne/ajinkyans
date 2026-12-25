import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { startWorker } from "../screen-test/fake-device.ts";

// Every photograph is sent by an open page, with a bot check of its own. A service worker that sent one would do it with neither, so
// public/sw.js must never send anything, nor read what waits to be sent (lib/upload-store.ts).
const script = readFileSync(join(import.meta.dirname, "../public/sw.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");

describe("the service worker and what is sent", () => {
  it("lets every request that sends something past, untouched", async () => {
    const worker = startWorker();
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const { answer, finished } = worker.load("/api/v1/uploads", { method, destination: "", mode: "cors" });
      await finished();
      assert.equal(answer, undefined, method);
    }
    assert.deepEqual(worker.asked, []);
  });

  it("wakes for nothing that happens with the app closed, such as the line coming back", () => {
    const wakesFor = [...script.matchAll(/addEventListener\(\s*"(\w+)"/g)].map(([, name]) => name!).sort();
    assert.deepEqual(wakesFor, ["activate", "fetch", "install", "message"]);
    assert.doesNotMatch(script, /self\.on\w+\s*=|\.sync\b|backgroundFetch|periodicSync/);
  });

  it("cannot reach the photographs that wait to be sent", () => {
    assert.doesNotMatch(script, /indexedDB|unsent|upload|FormData|turnstile/i);
  });
});
