import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { clefScorer, moderateStoredPhoto, type ClefAi } from "./moderate-photo.ts";
import type { ModerationStep } from "./moderation-log.ts";

// The start of a JPEG file. The check reads the picture's type from its bytes, so a test needs bytes that look like one.
const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const calm = {
  answers: {
    sexual: { type: "noul", noul: 0.1 },
    nudity: { type: "noul", noul: 0.1 },
    violence: { type: "noul", noul: 0.1 },
  },
};

const quiet = () => undefined;

describe("display photograph moderation", () => {
  it("scores the display bytes and never sends a remote URL", async () => {
    const seen: unknown[] = [];
    const ai: ClefAi = {
      run: async (_model, input) => {
        seen.push(input);
        return calm;
      },
    };
    const marked: string[] = [];
    const decision = await moderateStoredPhoto({
      pictures: [bytes],
      scorer: clefScorer(ai),
      mark: async (status) => {
        marked.push(status);
      },
    });
    const payload = JSON.stringify(seen[0]);
    assert.equal(decision, "clear");
    assert.equal(marked[0], "clear");
    assert.equal(payload.includes("http"), false);
    assert.equal(payload.includes(btoa(String.fromCharCode(...bytes))), true);
  });

  it("quarantines when the binding is missing, the model throws, or the clear write fails", async () => {
    const missing: string[] = [];
    const missingDecision = await moderateStoredPhoto({
      pictures: [bytes],
      scorer: clefScorer(undefined, quiet),
      report: quiet,
      mark: async (status) => {
        missing.push(status);
      },
    });
    const thrown: string[] = [];
    const thrownDecision = await moderateStoredPhoto({
      pictures: [bytes],
      report: quiet,
      scorer: async () => {
        throw new Error("model down");
      },
      mark: async (status) => {
        thrown.push(status);
      },
    });
    const recovered: string[] = [];
    const recoveredDecision = await moderateStoredPhoto({
      pictures: [bytes],
      report: quiet,
      scorer: async () => ({ sexual: 0, nudity: 0, violence: 0 }),
      mark: async (status) => {
        recovered.push(status);
        if (status === "clear") throw new Error("write failed");
      },
    });
    assert.equal(missingDecision, "quarantined");
    assert.equal(thrownDecision, "quarantined");
    assert.equal(recoveredDecision, "quarantined");
    assert.deepEqual(missing, ["quarantined"]);
    assert.deepEqual(thrown, ["quarantined"]);
    assert.deepEqual(recovered, ["clear", "quarantined"]);
  });

  describe("recording why the check failed", () => {
    type Seen = { step: ModerationStep; error: unknown };
    function recorder() {
      const seen: Seen[] = [];
      return { seen, report: (step: ModerationStep, error?: unknown) => void seen.push({ step, error }) };
    }
    const photo = Uint8Array.from({ length: 64 }, (_, index) => (index < 3 ? [0xff, 0xd8, 0xff][index]! : index));
    const calmScores = { sexual: 0, nudity: 0, violence: 0 };

    it("records nothing when the check works", async () => {
      const { seen, report } = recorder();
      const decision = await moderateStoredPhoto({
        pictures: [bytes],
        scorer: clefScorer({ run: async () => calm }, report),
        mark: async () => undefined,
        report,
      });
      assert.equal(decision, "clear");
      assert.deepEqual(seen, []);
    });

    it("records a missing AI connection and still holds the photo", async () => {
      const { seen, report } = recorder();
      const decision = await moderateStoredPhoto({
        pictures: [bytes],
        scorer: clefScorer(undefined, report),
        mark: async () => undefined,
        report,
      });
      assert.equal(decision, "quarantined");
      assert.deepEqual(seen.map((entry) => entry.step), ["binding"]);
    });

    it("records a failed AI call with its error and still holds the photo", async () => {
      const { seen, report } = recorder();
      const failure = new Error("model down");
      const marked: string[] = [];
      const decision = await moderateStoredPhoto({
        pictures: [bytes],
        scorer: clefScorer({ run: async () => Promise.reject(failure) }, report),
        mark: async (status) => void marked.push(status),
        report,
      });
      assert.equal(decision, "quarantined");
      assert.deepEqual(marked, ["quarantined"]);
      assert.deepEqual(seen, [{ step: "ai_call", error: failure }]);
    });

    it("records an answer it cannot read and still holds the photo", async () => {
      const { seen, report } = recorder();
      const decision = await moderateStoredPhoto({
        pictures: [bytes],
        scorer: clefScorer({ run: async () => ({ answers: {} }) }, report),
        mark: async () => undefined,
        report,
      });
      assert.equal(decision, "quarantined");
      assert.deepEqual(seen.map((entry) => entry.step), ["read_result"]);
    });

    it("records a failed save of the decision, then a failed hold", async () => {
      const { seen, report } = recorder();
      const decision = await moderateStoredPhoto({
        pictures: [bytes],
        scorer: async () => calmScores,
        mark: async () => {
          throw new Error("write failed");
        },
        report,
      });
      assert.equal(decision, "quarantined");
      assert.deepEqual(seen.map((entry) => entry.step), ["save_decision", "save_quarantine"]);
    });

    it("never hands the photo itself to the recorder", async () => {
      const { seen, report } = recorder();
      await moderateStoredPhoto({
        pictures: [photo],
        scorer: clefScorer({ run: async () => Promise.reject(new Error("model down")) }, report),
        mark: async () => undefined,
        report,
      });
      assert.equal(seen.some((entry) => entry.error instanceof Uint8Array), false);
      assert.equal(JSON.stringify(seen).includes(btoa(String.fromCharCode(...photo))), false);
    });
  });

  it("awaits the safety check and returns only the decision word", () => {
    const route = readFileSync(new URL("./upload-photo.ts", import.meta.url), "utf8");
    const model = readFileSync(new URL("./moderate-photo.ts", import.meta.url), "utf8");
    const mark = readFileSync(new URL("./mark-moderation.ts", import.meta.url), "utf8");
    const pending = route.indexOf('moderation_status: "pending"');
    const awaited = route.search(/await moderateStoredPhoto\(/);
    assert.equal(route.includes("0.5"), false);
    assert.equal(route.includes("0.7"), false);
    assert.match(route, /pictures: Object\.values\(copies\)/);
    assert.equal(route.includes("waitUntil"), false);
    assert.equal(route.includes("sexual"), false);
    assert.equal(route.includes("nudity"), false);
    assert.equal(route.includes("violence"), false);
    assert.equal(route.includes("noul"), false);
    assert.equal(route.includes('form.get("moderation")'), false);
    assert.ok(pending !== -1 && awaited !== -1 && pending < awaited);
    assert.match(route, /const moderation = await moderateStoredPhoto\(/);
    assert.match(route, /return json\(\{ id, moderation \}\)/);
    assert.match(route, /sendTagEmails\(/);
    assert.match(mark, /if \(!env\.SUPABASE_URL \|\| !env\.SUPABASE_SERVICE_ROLE_KEY\) throw new Error\("moderation"\)/);
    assert.equal(model.includes("0.5"), false);
    assert.equal(model.includes("0.7"), false);
  });
});
