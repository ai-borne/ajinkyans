import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { detectImageKind } from "@ajinkyans/core";
import { encodePhoto, type EncodedPhoto } from "./image-encode.ts";
import { samplePhotonImage, samplePng } from "./image-fixtures.ts";
import { clefScorer, moderateStoredPhoto, type ClefAi } from "./moderate-photo.ts";
import type { ModerationStep } from "./moderation-log.ts";

const calm = {
  answers: {
    sexual: { type: "noul", noul: 0.1 },
    nudity: { type: "noul", noul: 0.1 },
    violence: { type: "noul", noul: 0.1 },
  },
};

const TYPE_OF = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

// Stands in for Workers AI. Like the real service it refuses a request whose image bytes are not the type that was
// declared for them (error 3030), and it remembers what it was sent. A calm answer is returned for a valid request.
function strictAi() {
  const declared: string[] = [];
  const ai: ClefAi = {
    run: async (_model, input) => {
      const images = input.images as { content_type: string; base64: string }[];
      const image = images[0]!;
      declared.push(image.content_type);
      const bytes = Uint8Array.from(atob(image.base64), (char) => char.charCodeAt(0));
      const kind = detectImageKind(bytes);
      if (!kind || TYPE_OF[kind] !== image.content_type) {
        throw new Error("3030: Request body failed validation: images.0: image payload does not match its content type");
      }
      return calm;
    },
  };
  return { ai, declared };
}

function recorder() {
  const seen: ModerationStep[] = [];
  return { seen, report: (step: ModerationStep) => void seen.push(step) };
}

let encoded: EncodedPhoto;
before(async () => {
  encoded = await encodePhoto(samplePng({ width: 1200, height: 900, seed: 3 }));
});

describe("the photo check declares the type the picture really is", () => {
  it("clears an ordinary photograph: the display copy the upload makes is a JPEG, and it is declared as one", async () => {
    assert.equal(detectImageKind(encoded.display), "jpeg");
    const { ai, declared } = strictAi();
    const { report, seen } = recorder();
    const marked: string[] = [];
    const decision = await moderateStoredPhoto({
      bytes: encoded.display,
      scorer: clefScorer(ai, report),
      mark: async (status) => void marked.push(status),
      report,
    });
    assert.deepEqual(declared, ["image/jpeg"]);
    assert.deepEqual(seen, []);
    assert.equal(decision, "clear");
    assert.deepEqual(marked, ["clear"]);
  });

  it("declares the matching type for every kind of picture the server stores or accepts", async () => {
    const png = samplePng({ width: 64, height: 48, seed: 5 });
    // A lossless WebP, the format the masters of photographs saved before the JPEG master are still in.
    const picture = samplePhotonImage({ width: 64, height: 48, seed: 5 });
    const lossless = picture.get_bytes_webp();
    picture.free();
    for (const [label, bytes, type] of [
      ["jpeg", encoded.display, "image/jpeg"],
      ["jpeg master", encoded.master, "image/jpeg"],
      ["webp", lossless, "image/webp"],
      ["png", png, "image/png"],
    ] as const) {
      const { ai, declared } = strictAi();
      const scores = await clefScorer(ai, () => undefined)(bytes);
      assert.deepEqual(declared, [type], label);
      assert.ok(scores, label);
    }
  });

  it("still holds the photograph when the AI refuses the request, and says why", async () => {
    const { report, seen } = recorder();
    const refusing: ClefAi = { run: async () => Promise.reject(new Error("3030: Request body failed validation")) };
    const marked: string[] = [];
    const decision = await moderateStoredPhoto({
      bytes: encoded.display,
      scorer: clefScorer(refusing, report),
      mark: async (status) => void marked.push(status),
      report,
    });
    assert.equal(decision, "quarantined");
    assert.deepEqual(marked, ["quarantined"]);
    assert.deepEqual(seen, ["ai_call"]);
  });

  it("holds bytes that are not a recognised picture without asking the AI about them", async () => {
    const { ai, declared } = strictAi();
    const { report, seen } = recorder();
    const marked: string[] = [];
    for (const bytes of [Uint8Array.from([1, 2, 3, 4]), new Uint8Array(0), Uint8Array.from(new TextEncoder().encode("<svg></svg>"))]) {
      const decision = await moderateStoredPhoto({
        bytes,
        scorer: clefScorer(ai, report),
        mark: async (status) => void marked.push(status),
        report,
      });
      assert.equal(decision, "quarantined");
    }
    assert.deepEqual(declared, [], "the AI was never asked");
    assert.deepEqual(seen, ["image_type", "image_type", "image_type"]);
    assert.deepEqual(marked, ["quarantined", "quarantined", "quarantined"]);
  });

  it("does not guess a type: the declared type is never written into the scorer by hand", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("./moderate-photo.ts", import.meta.url), "utf8");
    assert.doesNotMatch(source, /content_type:\s*"/);
    assert.match(source, /detectImageKind\(/);
  });
});
