import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from "@/lib/theme";
import { axe } from "@/screen-test/axe";
import { ThemePicker } from "./theme-picker";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute(THEME_ATTRIBUTE);
});

describe("ThemePicker screen", () => {
  it("offers Light, Dark and System as one group, with the words from the content file", () => {
    render(<ThemePicker />);
    const group = screen.getByRole("group", { name: copy.theme.legend });
    expect(group).toHaveAccessibleDescription(copy.theme.hint);
    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("value"))).toEqual(["light", "dark", "system"]);
    expect(screen.getByRole("radio", { name: copy.theme.light })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: copy.theme.dark })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: copy.theme.system })).toBeInTheDocument();
    // Its heading belongs to the Settings section it sits in, so it draws none of its own.
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("starts on System", () => {
    render(<ThemePicker />);
    expect(screen.getByRole("radio", { name: copy.theme.system })).toBeChecked();
  });

  it("starts on the choice saved on this device", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(<ThemePicker />);
    expect(screen.getByRole("radio", { name: copy.theme.dark })).toBeChecked();
  });

  it("switches the page and saves the choice when one is picked, and switches back on System", async () => {
    const user = userEvent.setup();
    render(<ThemePicker />);
    await user.click(screen.getByRole("radio", { name: copy.theme.dark }));
    expect(screen.getByRole("radio", { name: copy.theme.dark })).toBeChecked();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    await user.click(screen.getByRole("radio", { name: copy.theme.light }));
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("light");
    await user.click(screen.getByRole("radio", { name: copy.theme.system }));
    expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it("works from the keyboard with the arrow keys", async () => {
    const user = userEvent.setup();
    render(<ThemePicker />);
    await user.tab();
    expect(screen.getByRole("radio", { name: copy.theme.system })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: copy.theme.dark })).toBeChecked();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ThemePicker />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
