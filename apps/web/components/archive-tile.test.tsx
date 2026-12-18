import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { THUMB_MAX_EDGE, photoImagePath } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { TILE_SIZE } from "@/view-models/photo-images";
import { ArchiveTile } from "./archive-tile";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const alt = copy.archive.alt("1998");

function tile(props: Partial<React.ComponentProps<typeof ArchiveTile>> = {}) {
  return render(
    <ul>
      <ArchiveTile url={photoImagePath(id, "thumb")} size={TILE_SIZE} alt={alt} onOpen={vi.fn()} {...props} />
    </ul>,
  );
}

describe("ArchiveTile screen", () => {
  it("shows the thumbnail with the words from the content file as its description", () => {
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("src", `/api/v1/photos/${id}/image/thumb`);
    expect(image.getAttribute("src")).not.toMatch(/master|display/);
  });

  it("loads the picture lazily and decodes it off the main thread", () => {
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("decoding", "async");
  });

  it("states the picture's width and height so the page does not jump while it loads", () => {
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("width", String(THUMB_MAX_EDGE));
    expect(image).toHaveAttribute("height", String((THUMB_MAX_EDGE * 3) / 4));
  });

  it("opens the photograph when the tile is pressed", async () => {
    const onOpen = vi.fn();
    tile({ onOpen });
    await userEvent.setup().click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("holds its place, and still names the photograph for a screen reader, before the picture has an address", () => {
    tile({ url: null });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: alt })).toBeInTheDocument();
  });

  it("shows the caption lines it is given", () => {
    tile({ lines: ["1998", copy.archive.batchNamed(2001)] });
    expect(screen.getByText("1998")).toBeInTheDocument();
    expect(screen.getByText(copy.archive.batchNamed(2001))).toBeInTheDocument();
  });

  it("has no accessibility violations, with a picture or without one", async () => {
    const withPicture = tile({ lines: ["1998"] });
    expect(await axe(withPicture.container)).toHaveNoViolations();
    withPicture.unmount();
    const without = tile({ url: null });
    expect(await axe(without.container)).toHaveNoViolations();
  });
});
