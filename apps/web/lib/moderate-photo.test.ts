import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { clefScorer, moderateStoredPhoto, type ClefAi } from "./moderate-photo.ts";

const bytes = Uint8Array.from([1, 2, 3, 4]);
const calm = {
  answers: {
    sexual: { type: "noul", noul: 0.1 },
    nudity: { type: "noul", noul: 0.1 },
    violence: { type: "noul", noul: 0.1 },
  },
};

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
      bytes,
      scorer: clefScorer(ai),
      mark: async (status) => {
        marked.push(status);
      },
    });
    const payload = JSON.stringify(seen[0]);
    assert.equal(decision, "clear");
    assert.equal(marked[0], "clear");
    assert.equal(payload.includes("http"), false);
    assert.equal(payload.includes(btoa(String.fromCharCode(1, 2, 3, 4))), true);
  });

  it("quarantines when the binding is missing, the model throws, or the clear write fails", async () => {
    const missing: string[] = [];
    const missingDecision = await moderateStoredPhoto({
      bytes,
      scorer: clefScorer(undefined),
      mark: async (status) => {
        missing.push(status);
      },
    });
    const thrown: string[] = [];
    const thrownDecision = await moderateStoredPhoto({
      bytes,
      scorer: async () => {
        throw new Error("model down");
      },
      mark: async (status) => {
        thrown.push(status);
      },
    });
    const recovered: string[] = [];
    const recoveredDecision = await moderateStoredPhoto({
      bytes,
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

  it("awaits the safety check and returns only the decision word", () => {
    const route = readFileSync(new URL("../app/api/v1/uploads/route.ts", import.meta.url), "utf8");
    const model = readFileSync(new URL("./moderate-photo.ts", import.meta.url), "utf8");
    const mark = readFileSync(new URL("./mark-moderation.ts", import.meta.url), "utf8");
    const pending = route.indexOf('moderation_status: "pending"');
    const awaited = route.search(/await moderateStoredPhoto\(/);
    assert.equal(route.includes("0.5"), false);
    assert.equal(route.includes("0.7"), false);
    assert.equal(route.includes("encoded.display"), true);
    assert.equal(route.includes("waitUntil"), false);
    assert.equal(route.includes("sexual"), false);
    assert.equal(route.includes("nudity"), false);
    assert.equal(route.includes("violence"), false);
    assert.equal(route.includes("noul"), false);
    assert.equal(route.includes('form.get("moderation")'), false);
    assert.ok(pending !== -1 && awaited !== -1 && pending < awaited);
    assert.match(route, /const moderation = await moderateStoredPhoto\(/);
    assert.match(route, /return json\(\{ id, moderation \}\)/);
    assert.match(route, /deliverTagEmails\(/);
    assert.match(mark, /if \(!env\.SUPABASE_URL \|\| !env\.SUPABASE_SERVICE_ROLE_KEY\) throw new Error\("moderation"\)/);
    assert.equal(model.includes("0.5"), false);
    assert.equal(model.includes("0.7"), false);
  });
});
