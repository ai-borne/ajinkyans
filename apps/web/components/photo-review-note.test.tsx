import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PhotoReviewNote } from "./photo-review-note";

describe("PhotoReviewNote screen", () => {
  it("says the photograph is waiting for review and who can see it meanwhile, in the content file's words", () => {
    render(<PhotoReviewNote held captainReview />);
    expect(screen.getByText(copy.archive.waitingForReview)).toBeInTheDocument();
    expect(screen.getByText(copy.photo.waiting(true))).toBeInTheDocument();
  });

  it("shows nothing for a photograph that is not held", () => {
    const { container } = render(<PhotoReviewNote held={false} captainReview />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names an admin alone as the approver while captain review is off", () => {
    render(<PhotoReviewNote held captainReview={false} />);
    expect(screen.getByText(copy.photo.waiting(false))).toBeInTheDocument();
    expect(screen.getByText(copy.photo.waiting(false)).textContent).toMatch(/until an admin approves it/);
  });

  it("names the people who can see it, so the uploader is not left thinking everyone can", () => {
    for (const on of [true, false]) {
      expect(copy.photo.waiting(on)).toMatch(/uploader/);
      expect(copy.photo.waiting(on)).toMatch(/captains/);
      expect(copy.photo.waiting(on)).toMatch(/admins/);
      expect(copy.photo.waiting(on)).toMatch(/approves/);
    }
  });

  it("is styled with the design tokens and has no accessibility violations", async () => {
    const { container } = render(<PhotoReviewNote held captainReview />);
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|#[0-9a-f]{3,6}\b/i);
    expect(await axe(container)).toHaveNoViolations();
  });
});
