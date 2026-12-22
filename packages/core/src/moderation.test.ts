import { describe, expect, it } from "vitest";
import { decideModeration, isHeldStatus, strictestScores } from "./moderation";

const clear = { sexual: 0.49, nudity: 0.49, violence: 0.69 };

describe("decideModeration", () => {
  it("quarantines sexual content or nudity at or above 0.5", () => {
    expect(decideModeration({ ...clear, sexual: 0.5 })).toBe("quarantined");
    expect(decideModeration({ ...clear, nudity: 0.5 })).toBe("quarantined");
    expect(decideModeration({ ...clear, sexual: 0.49, nudity: 0.49 })).toBe("clear");
  });

  it("quarantines graphic violence at or above 0.7", () => {
    expect(decideModeration({ ...clear, violence: 0.7 })).toBe("quarantined");
    expect(decideModeration({ ...clear, violence: 0.69 })).toBe("clear");
  });

  it("clears scores under both thresholds", () => {
    expect(decideModeration(clear)).toBe("clear");
  });

  it("quarantines a missing model result", () => {
    expect(decideModeration(null)).toBe("quarantined");
    expect(decideModeration(undefined)).toBe("quarantined");
    expect(decideModeration({ sexual: Number.NaN, nudity: 0, violence: 0 })).toBe("quarantined");
  });

  it("quarantines a thrown error", async () => {
    await expect(
      decideModeration(() => {
        throw new Error("model down");
      }),
    ).resolves.toBe("quarantined");
    await expect(decideModeration(() => Promise.reject(new Error("model down")))).resolves.toBe("quarantined");
    await expect(decideModeration(async () => null)).resolves.toBe("quarantined");
  });
});

describe("isHeldStatus", () => {
  it("holds everything that is not clear: waiting for its check, held by it, or rejected", () => {
    expect(isHeldStatus("pending")).toBe(true);
    expect(isHeldStatus("quarantined")).toBe(true);
    expect(isHeldStatus("rejected")).toBe(true);
  });

  it("does not hold a clear photograph", () => {
    expect(isHeldStatus("clear")).toBe(false);
  });

  it("says nothing, rather than guessing, when the status is not known", () => {
    for (const unknown of [null, undefined, 5, {}, ""]) expect(isHeldStatus(unknown)).toBeNull();
  });
});

describe("scoring several pictures as one photograph", () => {
  const calm = { sexual: 0.1, nudity: 0.2, violence: 0.3 };

  it("takes the worst score of each kind, so one bad picture is enough to hold the photograph", () => {
    const worst = strictestScores([calm, { sexual: 0.9, nudity: 0, violence: 0 }, { sexual: 0, nudity: 0.05, violence: 0.6 }]);
    expect(worst).toEqual({ sexual: 0.9, nudity: 0.2, violence: 0.6 });
    expect(decideModeration(worst)).toBe("quarantined");
    expect(decideModeration(strictestScores([calm, calm]))).toBe("clear");
  });

  it("gives no score, which holds the photograph, when any picture has none, a broken one, or there are no pictures", () => {
    const broken = { sexual: Number.NaN, nudity: 0, violence: 0 };
    for (const scores of [[calm, null], [null], [], [calm, broken]]) {
      expect(decideModeration(strictestScores(scores))).toBe("quarantined");
    }
  });
});
