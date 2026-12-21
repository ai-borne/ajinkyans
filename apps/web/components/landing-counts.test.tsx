import { render, screen } from "@testing-library/react";
import { parsePublicCounts } from "@ajinkyans/core";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { LandingCounts } from "./landing-counts";

const real = (alumni: number, batches: number) => parsePublicCounts([{ alumni, batches }]);

describe("LandingCounts screen", () => {
  it("shows exactly the numbers the database gave, in the copy file's words", () => {
    render(<LandingCounts counts={real(142, 23)} />);
    expect(screen.getByText(copy.home.counts(142, 23))).toBeInTheDocument();
  });

  it("uses the singular words for one alumnus from one batch", () => {
    render(<LandingCounts counts={real(1, 1)} />);
    expect(screen.getByText(copy.home.counts(1, 1))).toBeInTheDocument();
  });

  it("draws nothing at all when there is no answer", () => {
    const { container } = render(<LandingCounts counts={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when nobody has joined yet", () => {
    const { container } = render(<LandingCounts counts={real(0, 0)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing for figures that did not come from the database", () => {
    // A forgery, typed as never because nothing may claim to be RealCounts (packages/core/src/public-counts.test.ts).
    const lookalike = Object.freeze({ alumni: 900, batches: 40 }) as never;
    const { container } = render(<LandingCounts counts={lookalike} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("passes the accessibility check", async () => {
    const { container } = render(<LandingCounts counts={real(142, 23)} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
