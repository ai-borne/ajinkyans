import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { axe } from "@/screen-test/axe";
import { Input } from "./input";
import { Label } from "./label";
import { Textarea } from "./textarea";

function field(Control: typeof Input | typeof Textarea) {
  return (
    <div>
      <Label htmlFor="f">Caption</Label>
      <Control id="f" placeholder="Shown with the photograph" />
    </div>
  );
}

describe("Input screen", () => {
  it("has room for a finger, with a visible border and a focus ring", () => {
    render(<Input aria-label="School number" />);
    const input = screen.getByRole("textbox", { name: "School number" });
    expect(input).toHaveClass("min-h-touch");
    expect(input).toHaveClass("border-border", "bg-surface-raised", "text-text");
    expect(input).toHaveClass("focus-visible:ring-2", "focus-visible:ring-focus", "focus-visible:ring-offset-2");
  });

  it("uses the muted role for the placeholder, which reaches 4.5 to 1", () => {
    render(<Input aria-label="Tags" placeholder="1204, 1188" />);
    expect(screen.getByPlaceholderText("1204, 1188")).toHaveClass("placeholder:text-text-muted");
  });

  it("takes focus on Tab and accepts typing", async () => {
    const user = userEvent.setup();
    render(<Input aria-label="School number" />);
    await user.tab();
    const input = screen.getByRole("textbox", { name: "School number" });
    expect(input).toHaveFocus();
    await user.type(input, "1204");
    expect(input).toHaveValue("1204");
  });

  it("looks disabled and cannot be typed into", async () => {
    const user = userEvent.setup();
    render(<Input aria-label="School number" disabled defaultValue="1204" />);
    const input = screen.getByRole("textbox", { name: "School number" });
    expect(input).toBeDisabled();
    expect(input).toHaveClass("disabled:bg-disabled-surface", "disabled:text-disabled-text", "disabled:cursor-not-allowed");
    await user.type(input, "9");
    expect(input).toHaveValue("1204");
  });

  it("marks an invalid field with the action colour and keeps its focus ring", () => {
    render(<Input aria-label="Year" aria-invalid="true" />);
    expect(screen.getByRole("textbox", { name: "Year" })).toHaveClass("aria-invalid:border-action");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(field(Input));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("Textarea screen", () => {
  it("matches the input: border, focus ring, placeholder and disabled look", () => {
    render(<Textarea aria-label="Caption" placeholder="Shown with the photograph" disabled />);
    const box = screen.getByRole("textbox", { name: "Caption" });
    expect(box).toHaveClass("border-border", "bg-surface-raised", "text-base");
    expect(box).toHaveClass("focus-visible:ring-2", "focus-visible:ring-focus", "placeholder:text-text-muted");
    expect(box).toHaveClass("disabled:bg-disabled-surface", "disabled:cursor-not-allowed");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(field(Textarea));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("Label screen", () => {
  it("is 17px, and names its field so a click focuses it", async () => {
    render(field(Input));
    const label = screen.getByText("Caption");
    expect(label).toHaveClass("text-base", "text-text");
    await userEvent.setup().click(label);
    expect(screen.getByLabelText("Caption")).toHaveFocus();
  });
});
