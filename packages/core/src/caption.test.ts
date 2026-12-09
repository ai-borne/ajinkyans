import { describe, expect, it } from "vitest";
import { buildPhotographCaption, photographCaptionLines } from "./caption";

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

  it("adds the batch label when one is provided", () => {
    expect(
      buildPhotographCaption({
        captureOn: "1998-06-21",
        batchLabel: "Batch 2001",
        occasion: "sports",
        house: "karve",
        note: "Final match",
        tags: [],
        undatedLabel,
      }),
    ).toBe("1998-06-21 · Batch 2001 · Sports · Karve · Final match");
  });

  it("splits a caption into the day, the details, the note, and the names", () => {
    expect(
      photographCaptionLines({
        captureOn: "1998-06-21",
        batchLabel: "Batch 2004",
        occasion: "founders_day",
        house: "tilak",
        note: "Morning assembly on the ground",
        tags: [{ schoolNumber: "3711", username: "Sunil Pawar" }],
        undatedLabel,
      }),
    ).toEqual([
      "1998-06-21",
      "Batch 2004 · Founders Day · Tilak",
      "Morning assembly on the ground",
      "Sunil Pawar",
    ]);
  });

  it("keeps one undated line and omits a number with no profile", () => {
    expect(
      photographCaptionLines({
        captureOn: null,
        occasion: null,
        house: null,
        note: "   ",
        tags: [{ schoolNumber: "9999", username: null }],
        undatedLabel,
      }),
    ).toEqual([undatedLabel]);
  });

  it("joins the lines into the single caption", () => {
    const input = {
      captureOn: "1998-06-21",
      occasion: "sports" as const,
      house: "karve" as const,
      note: "Final match",
      tags: [
        { schoolNumber: "1188", username: "Bev" },
        { schoolNumber: "9999", username: null },
        { schoolNumber: "1204", username: "Ada" },
      ],
      undatedLabel,
    };
    expect(photographCaptionLines(input).join(" · ")).toBe(buildPhotographCaption(input));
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
