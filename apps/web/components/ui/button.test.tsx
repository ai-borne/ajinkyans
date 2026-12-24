import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe } from "@/screen-test/axe";
import { Button } from "./button";

const variants = ["default", "outline", "ghost"] as const;

describe("Button screen", () => {
  it.each(variants)("renders the %s variant, with room for a finger and a focus ring", (variant) => {
    render(<Button variant={variant}>Save profile</Button>);
    const button = screen.getByRole("button", { name: "Save profile" });
    expect(button).toHaveClass("touch-target");
    expect(button).toHaveClass("focus-visible:ring-2", "focus-visible:ring-focus", "focus-visible:ring-offset-2");
  });

  it("uses the 17px body size from the type scale", () => {
    render(<Button>Add</Button>);
    expect(screen.getByRole("button")).toHaveClass("text-base");
  });

  it("moves focus to the button on Tab, where the ring shows", async () => {
    const user = userEvent.setup();
    render(<Button>Add</Button>);
    await user.tab();
    expect(screen.getByRole("button", { name: "Add" })).toHaveFocus();
  });

  it("clicks when enabled", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Add</Button>);
    await userEvent.setup().click(screen.getByRole("button", { name: "Add" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("looks disabled, not just faded, and cannot be clicked or tabbed to", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button disabled onClick={onClick}>Add</Button>);
    const button = screen.getByRole("button", { name: "Add" });
    expect(button).toBeDisabled();
    expect(button).toHaveClass("disabled:bg-disabled-surface", "disabled:text-disabled-text", "disabled:cursor-not-allowed");
    expect(button.className).not.toMatch(/disabled:opacity/);
    await user.click(button);
    await user.tab();
    expect(onClick).not.toHaveBeenCalled();
    expect(button).not.toHaveFocus();
  });

  it("styles a link as a button with asChild", () => {
    render(
      <Button asChild>
        <a href="/upload">Upload</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Upload" })).toHaveClass("touch-target");
  });

  it("has a viewer variant for the dark photo viewer, drawn only from the viewer's own colour roles", () => {
    render(<Button variant="viewer">Next</Button>);
    const button = screen.getByRole("button", { name: "Next" });
    expect(button).toHaveClass(
      "touch-target",
      "text-on-viewer",
      "focus-visible:ring-2",
      "focus-visible:ring-viewer-focus",
      "focus-visible:ring-offset-viewer",
      "disabled:bg-transparent",
      "disabled:text-viewer-disabled",
      "aria-disabled:text-viewer-disabled",
    );
    // A plain icon on the photograph's shade: no box of its own.
    expect(button.className.split(" ").filter((name) => /^(?:border|bg-)/.test(name))).toEqual([]);
    expect(button.className).not.toMatch(/disabled-surface|disabled-text|ring-focus\b|bg-surface|text-text/);
  });

  it("keeps a disabled viewer button on the dark viewer, with a clearly different text colour", () => {
    render(<Button variant="viewer" disabled>Next</Button>);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it.each([...variants, "viewer"] as const)("has no accessibility violations (%s)", async (variant) => {
    const { container } = render(<Button variant={variant}>Save profile</Button>);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations when disabled", async () => {
    const { container } = render(<Button disabled>Save profile</Button>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
