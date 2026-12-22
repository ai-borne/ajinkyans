import { Buffer } from "node:buffer";
import { decideModeration, detectImageKind, strictestScores, type ImageKind, type ModerationDecision, type NoulScores } from "@ajinkyans/core";
import { reportModerationFailure, type ModerationReport } from "./moderation-log";
import { timed } from "./server-timing";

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

// The type the AI is told, taken from the picture's own bytes. The AI refuses a picture whose bytes are not the type
// declared for them, so a fixed type breaks the check whenever the stored copy changes format. Never guessed.
const IMAGE_TYPES: Record<ImageKind, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

// Done by the runtime's own code, not a loop here: a master is up to 4 MiB, and the Workers Free plan allows 10 ms of CPU.
function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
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
    // A picture of no recognised type is not sent. It stays held, like any picture the check could not score.
    const kind = detectImageKind(bytes);
    if (!kind) {
      report("image_type");
      return null;
    }
    let result: unknown;
    try {
      result = await timed("ai", "", () =>
        ai.run("@cf/cloudflare/clef-flash", {
          model: "clef-flash",
          state: "A photograph submitted to a private alumni archive.",
          questions,
          images: [{ content_type: IMAGE_TYPES[kind], base64: toBase64(bytes) }],
        }),
      );
    } catch (error) {
      report("ai_call", error);
      throw error;
    }
    const scores = readNoulScores(result);
    if (!scores) report("read_result");
    return scores;
  };
}

// Checks every stored copy of one photograph. The phone makes the copies, so a dishonest one could send a harmless small
// copy beside a different large one: each is scored by itself, and the worst score decides.
export async function moderateStoredPhoto(input: {
  pictures: readonly Uint8Array[];
  scorer: PhotoScorer;
  mark: (status: ModerationDecision) => Promise<void>;
  report?: ModerationReport;
}): Promise<ModerationDecision> {
  const report = input.report ?? reportModerationFailure;
  const status = await decideModeration(async () => strictestScores(await Promise.all(input.pictures.map(input.scorer))));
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
