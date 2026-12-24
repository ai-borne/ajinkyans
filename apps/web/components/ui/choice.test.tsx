import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { THEME_CHOICES } from "@/lib/theme";
import { axe } from "@/screen-test/axe";
import { Choice } from "./choice";
import { Select } from "./select";

function Choices() {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <fieldset>
      <legend>{copy.theme.legend}</legend>
      {THEME_CHOICES.map((value) => (
        <Choice key={value} name="theme" value={value} checked={picked === value} onChoose={() => setPicked(value)}>
          {copy.theme[value]}
        </Choice>
      ))}
    </fieldset>
  );
}

describe("Choice screen", () => {
  it("is a real radio button, so only one of a group is ever chosen, by tap or by arrow key", async () => {
    const user = userEvent.setup();
    render(<Choices />);
    const [first, second] = THEME_CHOICES.map((value) => screen.getByRole("radio", { name: copy.theme[value] }));
    await user.click(screen.getByText(copy.theme[THEME_CHOICES[0]]));
    expect(first).toBeChecked();
    await user.keyboard("{ArrowRight}");
    expect(second).toBeChecked();
    expect(first).not.toBeChecked();
  });

  it("is pressed anywhere on it, with room for a finger, a control's line and a focus ring", () => {
    render(<Choices />);
    const label = screen.getByText(copy.theme[THEME_CHOICES[0]]).closest("label");
    expect(label).toHaveClass("min-h-touch", "border-border", "has-[:checked]:bg-action", "has-[:focus-visible]:ring-2");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Choices />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("Select screen", () => {
  it("looks like every other field: room for a finger, a control's line and a focus ring", async () => {
    const { container } = render(
      <label>
        {copy.archive.house}
        <Select defaultValue="">
          <option value="">{copy.any}</option>
        </Select>
      </label>,
    );
    expect(screen.getByRole("combobox", { name: copy.archive.house })).toHaveClass("min-h-touch", "border-border", "focus-visible:ring-2");
    expect(await axe(container)).toHaveNoViolations();
  });
});
