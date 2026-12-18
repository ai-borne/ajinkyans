import { decideModeration, type ModerationDecision, type NoulScores } from "@ajinkyans/core";
import { reportModerationFailure, type ModerationReport } from "./moderation-log";

export type PhotoScorer = (bytes: Uint8Array) => Promise<NoulScores | null>;

export type ClefAi = {
  run: (model: "@cf/cloudflare/clef-flash", input: Record<string, unknown>) => Promise<unknown>;
};

const questions = {
  sexual: {
    type: "noul",
    instructions: "Does this photograph contain sexual content?",
    criteria: { true: "Sexual content is visible.", false: "No sexual content is visible." },
  },
  nudity: {
    type: "noul",
    instructions: "Does this photograph contain nudity?",
    criteria: { true: "Nudity is visible.", false: "No nudity is visible." },
  },
  violence: {
    type: "noul",
    instructions: "Does this photograph contain graphic violence?",
    criteria: { true: "Graphic violence is visible.", false: "No graphic violence is visible." },
  },
};

function toBase64(bytes: Uint8Array) {
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}

function readNoul(value: unknown): number | null {
  if (!value || typeof value !== "object" || !("noul" in value)) return null;
  const score = (value as { noul?: unknown }).noul;
  return typeof score === "number" && Number.isFinite(score) ? score : null;
}

export function readNoulScores(result: unknown): NoulScores | null {
  if (!result || typeof result !== "object" || !("answers" in result)) return null;
  const answers = (result as { answers?: unknown }).answers;
  if (!answers || typeof answers !== "object") return null;
  const record = answers as { sexual?: unknown; nudity?: unknown; violence?: unknown };
  const sexual = readNoul(record.sexual);
  const nudity = readNoul(record.nudity);
  const violence = readNoul(record.violence);
  if (sexual == null || nudity == null || violence == null) return null;
  return { sexual, nudity, violence };
}

export function clefScorer(ai: ClefAi | undefined, report: ModerationReport = reportModerationFailure): PhotoScorer {
  return async (bytes) => {
    if (!ai) {
      report("binding");
      return null;
    }
    let result: unknown;
    try {
      result = await ai.run("@cf/cloudflare/clef-flash", {
        model: "clef-flash",
        state: "A photograph submitted to a private alumni archive.",
        questions,
        images: [{ content_type: "image/webp", base64: toBase64(bytes) }],
      });
    } catch (error) {
      report("ai_call", error);
      throw error;
    }
    const scores = readNoulScores(result);
    if (!scores) report("read_result");
    return scores;
  };
}

export async function moderateStoredPhoto(input: {
  bytes: Uint8Array;
  scorer: PhotoScorer;
  mark: (status: ModerationDecision) => Promise<void>;
  report?: ModerationReport;
}): Promise<ModerationDecision> {
  const report = input.report ?? reportModerationFailure;
  const status = await decideModeration(() => input.scorer(input.bytes));
  try {
    await input.mark(status);
    return status;
  } catch (error) {
    report("save_decision", error);
    if (status !== "quarantined") {
      await input.mark("quarantined").catch((fallback: unknown) => report("save_quarantine", fallback));
    }
    return "quarantined";
  }
}
