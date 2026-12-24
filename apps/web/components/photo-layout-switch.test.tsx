import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUT_COOKIE } from "@/lib/photo-layout-cookie";
import { axe } from "@/screen-test/axe";
import { laidOut } from "@/screen-test/photo-layout";
import { PhotoLayoutSwitch } from "./photo-layout-switch";

const { grid, single } = copy.archive.layouts;
const radio = (name: string) => screen.getByRole("radio", { name });

afterEach(() => (document.cookie = `${PHOTO_LAYOUT_COOKIE}=; path=/; max-age=0`));

describe("PhotoLayoutSwitch screen", () => {
  it("is one choice of two, named from the content file, with the present one picked", () => {
    render(laidOut("single", <PhotoLayoutSwitch />));
    expect(screen.getByRole("group", { name: copy.archive.layout })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(radio(single)).toBeChecked();
    expect(radio(grid)).not.toBeChecked();
  });

  it("changes with a tap, and with the arrow keys, like any group of choices", async () => {
    const user = userEvent.setup();
    render(laidOut("grid", <PhotoLayoutSwitch />));
    await user.click(screen.getByText(single));
    expect(radio(single)).toBeChecked();
    expect(document.cookie).toContain(`${PHOTO_LAYOUT_COOKIE}=single`);
    await user.keyboard("{ArrowLeft}");
    expect(radio(grid)).toBeChecked();
    expect(radio(grid)).toHaveFocus();
  });

  it("has the choice picked in the server's own HTML, so the other is never seen first", () => {
    expect(renderToString(laidOut("single", <PhotoLayoutSwitch />))).toMatch(/checked=""[^>]*value="single"|value="single"[^>]*checked=""/);
  });

  it("gives each choice room for a finger, and passes the accessibility check", async () => {
    const { container } = render(laidOut("grid", <PhotoLayoutSwitch />));
    for (const name of [grid, single]) expect(screen.getByText(name)).toHaveClass("min-h-touch", "min-w-touch");
    expect(await axe(container)).toHaveNoViolations();
  });
});
