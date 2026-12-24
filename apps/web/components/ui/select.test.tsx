import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { axe } from "@/screen-test/axe";
import { Select } from "./select";

const list = (onChange = vi.fn()) => (
  <label>
    House
    <Select onChange={onChange} defaultValue="">
      <option value="">Any</option>
      <option value="nehru">Nehru</option>
    </Select>
  </label>
);

it("draws its own field, because Safari keeps its own list at 25px whatever height it is given", () => {
  render(list());
  expect(screen.getByRole("combobox", { name: "House" })).toHaveClass("appearance-none", "min-h-touch");
});

it("is still the browser's own list: it is named by its label, and choosing works", async () => {
  const onChange = vi.fn();
  const { container } = render(list(onChange));
  const field = screen.getByRole("combobox", { name: "House" });
  await userEvent.selectOptions(field, "nehru");
  expect(field).toHaveValue("nehru");
  expect(onChange).toHaveBeenCalledOnce();
  expect(await axe(container)).toHaveNoViolations();
});

it("lets a finger that lands on the arrow reach the list under it", () => {
  const { container } = render(list());
  expect(container.querySelector("svg")).toHaveClass("pointer-events-none");
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});
