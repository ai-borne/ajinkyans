import { describe, expect, it } from "vitest";
import { FINISH_SIGN_OUT_PATH, isSignOutPath, SIGN_OUT_OUTCOMES, SIGN_OUT_PATH, SIGN_OUT_WAITS, signOutAnswer } from "./sign-out";

describe("the addresses of a sign-out", () => {
  it("are two, and nothing that only looks like one", () => {
    for (const path of [SIGN_OUT_PATH, FINISH_SIGN_OUT_PATH]) expect(isSignOutPath(path), path).toBe(true);
    for (const path of ["/", "", "/auth", "/auth/callback", `${SIGN_OUT_PATH}s`, `${SIGN_OUT_PATH}/more`, `/x${SIGN_OUT_PATH}`, SIGN_OUT_PATH.toUpperCase()]) expect(isSignOutPath(path), path).toBe(false);
  });
});

describe("how long a member who signs out waits", () => {
  it("is six seconds until the device is cleared, and the page gives up on our server only well after that server would have answered", () => {
    expect(SIGN_OUT_WAITS.device + SIGN_OUT_WAITS.service).toBeLessThanOrEqual(6000);
    expect(SIGN_OUT_WAITS.answer).toBeGreaterThanOrEqual(2 * SIGN_OUT_WAITS.service);
  });
});

describe("what the server answers", () => {
  it("is finished when nothing is left to do, and never for a sign-out that nobody can finish", () => {
    expect(SIGN_OUT_OUTCOMES.map((outcome) => signOutAnswer(outcome))).toEqual([
      { finished: true, outcome: "finished" },
      { finished: false, outcome: "unfinished" },
      { finished: false, outcome: "lost" },
      { finished: true, outcome: "none" },
    ]);
  });
});
