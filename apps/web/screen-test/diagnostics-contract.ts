import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Diagnostics, DiagnosticReport } from "@/lib/diagnostics";

// What every version of the diagnostics (lib/diagnostics.ts) owes the app: the browser's, the made-up one the tests use, and an app's own
// on Sentry's kit for phones.

export type DiagnosticsWorld = {
  start: () => Diagnostics;
  /** What has been handed over to be sent, the oldest first. */
  handedOver: () => Promise<DiagnosticReport[]>;
};

export function diagnosticsContract(version: string, makeWorld: () => DiagnosticsWorld): void {
  describe(`the diagnostics: ${version}`, () => {
    it("hand over what they are told, in the order they are told it", async () => {
      const world = makeWorld();
      const diagnostics = world.start();
      diagnostics.report({ area: "upload", step: "answer", status: 503 });
      diagnostics.report({ area: "tags", step: "save" });
      assert.deepEqual((await world.handedOver()).map(({ area }) => area), ["upload", "tags"]);
    });

    it("never throw at the one who reports, whatever they are given", () => {
      const diagnostics = makeWorld().start();
      for (const error of [undefined, null, "words", { odd: true }, new Error("words")]) diagnostics.report({ area: "screen", error });
      diagnostics.crumb("uploadStarted");
      diagnostics.setRelease("58df1bf");
      diagnostics.watch();
    });
  });
}
