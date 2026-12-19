import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PhotoReviewNote } from "./photo-review-note";

describe("PhotoReviewNote screen", () => {
  it("says the photograph is waiting for review and who can see it meanwhile, in the content file's words", () => {
    render(<PhotoReviewNote held />);
    expect(screen.getByText(copy.archive.waitingForReview)).toBeInTheDocument();
    expect(screen.getByText(copy.photo.waiting)).toBeInTheDocument();
  });

  it("shows nothing for a photograph that is not held", () => {
    const { container } = render(<PhotoReviewNote held={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names the people who can see it and who approves it, in one sentence: the uploader and the admins, an admin approving", () => {
    render(<PhotoReviewNote held />);
    expect(screen.getByText(copy.photo.waiting).textContent).toBe(
      "Only you and the admins can see this photograph until an admin approves it.",
    );
  });

  it("is styled with the design tokens and has no accessibility violations", async () => {
    const { container } = render(<PhotoReviewNote held />);
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|#[0-9a-f]{3,6}\b/i);
    expect(await axe(container)).toHaveNoViolations();
  });
});
