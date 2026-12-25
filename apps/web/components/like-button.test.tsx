import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { LikeButton } from "./like-button";

const heart = () => screen.getByRole("button", { name: copy.likes.like }).querySelector("svg")!;

describe("LikeButton screen", () => {
  it("is named from the content file and says whether the member has liked the photograph", () => {
    const { rerender } = render(<LikeButton liked={false} count={3} onToggle={() => undefined} />);
    expect(screen.getByRole("button", { name: copy.likes.like })).toHaveAttribute("aria-pressed", "false");
    rerender(<LikeButton liked count={4} onToggle={() => undefined} />);
    expect(screen.getByRole("button", { name: copy.likes.like })).toHaveAttribute("aria-pressed", "true");
  });

  it("writes the count from the content file, one like or many", () => {
    expect(copy.likes.count(1)).toBe("1 like");
    expect(copy.likes.count(12)).toBe("12 likes");
    expect(copy.likes.count(0)).toBe("0 likes");
    const { rerender } = render(<LikeButton liked count={1} onToggle={() => undefined} />);
    expect(screen.getByText(copy.likes.count(1))).toBeInTheDocument();
    rerender(<LikeButton liked={false} count={12} onToggle={() => undefined} />);
    expect(screen.getByText(copy.likes.count(12))).toBeInTheDocument();
  });

  it("shows no count until the count is known, and never says who liked", () => {
    const { container } = render(<LikeButton liked={false} count={null} onToggle={() => undefined} />);
    expect(container).toHaveTextContent(copy.likes.like);
    expect(container.textContent).toBe(copy.likes.like);
  });

  it("hands a tap to the screen, and is a finger's width and height", async () => {
    const onToggle = vi.fn();
    render(<LikeButton liked={false} count={0} onToggle={onToggle} />);
    const button = screen.getByRole("button", { name: copy.likes.like });
    expect(button).toHaveClass("touch-target");
    await userEvent.setup().click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("has its number in its name in the viewer too, where the heart and the number are one control", () => {
    render(<LikeButton liked={false} count={12} tone="viewer" onToggle={() => undefined} />);
    expect(screen.getByRole("button", { name: copy.likes.likeWithCount(12) })).toHaveTextContent(/^12$/);
  });

  it("fills the heart with the liked colour role only when liked, on the page and in the viewer", () => {
    const { rerender } = render(<LikeButton liked={false} count={0} onToggle={() => undefined} />);
    expect(heart().getAttribute("class")).not.toMatch(/liked/);
    rerender(<LikeButton liked count={1} onToggle={() => undefined} />);
    expect(heart()).toHaveClass("fill-liked", "text-liked");
    rerender(<LikeButton liked count={1} tone="viewer" onToggle={() => undefined} />);
    const inViewer = screen.getByRole("button", { name: copy.likes.likeWithCount(1) }).querySelector("svg");
    expect(inViewer).toHaveClass("fill-viewer-liked", "text-viewer-liked");
    expect(inViewer).toHaveAttribute("aria-hidden", "true");
  });

  it("is only the heart with its number beside it in the list, with no box round it, and says the number in its name", () => {
    const { rerender } = render(<LikeButton liked={false} count={12} tone="card" onToggle={() => undefined} />);
    const button = screen.getByRole("button", { name: copy.likes.likeWithCount(12) });
    expect(button).toHaveTextContent(/^12$/);
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(button).toHaveClass("touch-target");
    expect(button.className.split(" ")).not.toContain("border");
    expect(button).toHaveAttribute("aria-pressed", "false");
    rerender(<LikeButton liked count={1} tone="card" onToggle={() => undefined} />);
    expect(screen.getByRole("button", { name: "Like, 1 like", pressed: true }).querySelector("svg")).toHaveClass("fill-liked", "text-liked");
    rerender(<LikeButton liked={false} count={null} tone="card" onToggle={() => undefined} />);
    expect(screen.getByRole("button", { name: copy.likes.like })).toHaveTextContent(/^$/);
  });

  it("has no accessibility violations, liked or not", async () => {
    const { container, rerender } = render(<LikeButton liked={false} count={2} onToggle={() => undefined} />);
    expect(await axe(container)).toHaveNoViolations();
    rerender(<LikeButton liked count={3} tone="viewer" onToggle={() => undefined} />);
    expect(await axe(container)).toHaveNoViolations();
    rerender(<LikeButton liked count={3} tone="card" onToggle={() => undefined} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
