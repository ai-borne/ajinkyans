import { describe, expect, it } from "vitest";
import { buildPhotographCaption } from "./caption";

const undatedLabel = "Undated";

describe("photograph caption", () => {
  it("joins the date, occasion, house, note, and usernames for tagged school numbers", () => {
    expect(
      buildPhotographCaption({
        captureOn: "1998-06-21",
        occasion: "sports",
        house: "karve",
        note: "Final match",
        tags: [
          { schoolNumber: "1188", username: "Bev" },
          { schoolNumber: "9999", username: null },
          { schoolNumber: "1204", username: "Ada" },
        ],
        undatedLabel,
      }),
    ).toBe("1998-06-21 · Sports · Karve · Final match · Ada, Bev");
  });

  it("omits a tagged school number with no profile", () => {
    const caption = buildPhotographCaption({
      captureOn: null,
      occasion: null,
      house: null,
      note: "   ",
      tags: [{ schoolNumber: "9999", username: null }],
      undatedLabel,
    });
    expect(caption).toBe(undatedLabel);
    expect(caption).not.toContain("9999");
  });
});
