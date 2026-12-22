export type NoulScores = {
  sexual: number;
  nudity: number;
  violence: number;
};

export type ModerationDecision = "clear" | "quarantined";

const SEXUAL_OR_NUDITY = 0.5;
const GRAPHIC_VIOLENCE = 0.7;

function finiteScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function decideScores(scores: NoulScores | null | undefined): ModerationDecision {
  if (!scores || !finiteScore(scores.sexual) || !finiteScore(scores.nudity) || !finiteScore(scores.violence)) {
    return "quarantined";
  }
  if (scores.sexual >= SEXUAL_OR_NUDITY || scores.nudity >= SEXUAL_OR_NUDITY || scores.violence >= GRAPHIC_VIOLENCE) {
    return "quarantined";
  }
  return "clear";
}

export function decideModeration(scores: NoulScores | null | undefined): ModerationDecision;
export function decideModeration(load: () => Promise<NoulScores | null | undefined>): Promise<ModerationDecision>;
export function decideModeration(
  input: NoulScores | null | undefined | (() => Promise<NoulScores | null | undefined>),
): ModerationDecision | Promise<ModerationDecision> {
  if (typeof input === "function") {
    return Promise.resolve()
      .then(() => input())
      .then((scores) => decideScores(scores))
      .catch(() => "quarantined" as const);
  }
  return decideScores(input);
}

// One score for a photograph that is stored as several pictures: the worst of each kind, so one bad picture is enough to
// hold it. If any picture has no readable score, or there are none, there is no score at all, and that holds it too.
export function strictestScores(scores: readonly (NoulScores | null)[]): NoulScores | null {
  const read = scores.filter((score): score is NoulScores => score != null && Object.values(score).every(finiteScore));
  if (read.length === 0 || read.length !== scores.length) return null;
  const worst = (kind: keyof NoulScores) => Math.max(...read.map((score) => score[kind]));
  return { sexual: worst("sexual"), nudity: worst("nudity"), violence: worst("violence") };
}

// A photograph is held while it is not clear: waiting for its check, held by it, or rejected. This is the one place the
// rule is written. It answers null, never a guess, when the status was not read.
export function isHeldStatus(status: unknown): boolean | null {
  return typeof status === "string" && status !== "" ? status !== "clear" : null;
}
