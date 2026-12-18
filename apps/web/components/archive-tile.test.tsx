import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THUMB_MAX_EDGE, photoImagePath } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { PLACEHOLDER_TONES } from "@/lib/photo-placeholder";
import { axe } from "@/screen-test/axe";
import { TILE_SIZE } from "@/view-models/photo-images";
import { ArchiveTile } from "./archive-tile";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const alt = copy.archive.alt("1998");
const box = { width: 320, height: 240 };

function tile(props: Partial<React.ComponentProps<typeof ArchiveTile>> = {}) {
  return render(
    <ul>
      <ArchiveTile
        url={photoImagePath(id, "thumb")}
        size={TILE_SIZE}
        box={box}
        placeholder="placeholder-1"
        alt={alt}
        onOpen={vi.fn()}
        {...props}
      />
    </ul>,
  );
}

// jsdom has no media queries. This stands in for the device's "reduce motion" setting.
function reduceMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

afterEach(() => vi.unstubAllGlobals());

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

  it("opens the photograph when the tile is pressed", async () => {
    const onOpen = vi.fn();
    tile({ onOpen });
    await userEvent.setup().click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("shows the caption lines it is given", () => {
    tile({ lines: ["1998", copy.archive.batchNamed(2001)] });
    expect(screen.getByText("1998")).toBeInTheDocument();
    expect(screen.getByText(copy.archive.batchNamed(2001))).toBeInTheDocument();
  });
});

describe("ArchiveTile keeps the page from jumping", () => {
  it("states the picture's own width and height, so the browser knows its shape before it arrives", () => {
    tile({ size: { width: THUMB_MAX_EDGE, height: (THUMB_MAX_EDGE * 3) / 4 } });
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("width", String(THUMB_MAX_EDGE));
    expect(image).toHaveAttribute("height", String((THUMB_MAX_EDGE * 3) / 4));
  });

  it("states a portrait photograph's width and height the right way round", () => {
    tile({ size: { width: 360, height: 480 } });
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("width", "360");
    expect(image).toHaveAttribute("height", "480");
  });

  it("reserves a box of the size the layout gave it, before any picture has loaded", () => {
    tile({ box: { width: 301, height: 199 } });
    const item = screen.getByRole("listitem");
    expect(item).toHaveStyle({ width: "301px" });
    expect(screen.getByRole("img", { name: alt }).parentElement).toHaveStyle({ height: "199px" });
  });

  it("holds the same box, with the same words for a screen reader, when the photograph has no address yet", () => {
    tile({ url: null, box: { width: 301, height: 199 } });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveStyle({ width: "301px" });
    expect(screen.getByRole("button", { name: alt })).toBeInTheDocument();
  });

  it("draws the whole photograph inside its box, never cropped", () => {
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveClass("object-contain");
    expect(image).toHaveClass("h-full", "w-full");
  });
});

describe("ArchiveTile soft colour", () => {
  it.each(PLACEHOLDER_TONES)("shows the %s colour behind the picture, as a design token", (tone) => {
    tile({ placeholder: tone });
    const behind = screen.getByRole("img", { name: alt }).parentElement;
    expect(behind).toHaveClass(`bg-${tone}`);
  });

  it("shows the soft colour on its own when there is no picture, and never any image of the photograph", () => {
    tile({ url: null, placeholder: "placeholder-4" });
    expect(screen.getByRole("button").querySelector(".bg-placeholder-4")).not.toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("ArchiveTile fade-in", () => {
  it("starts see-through and fades the picture in once it has loaded", () => {
    reduceMotion(false);
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveClass("opacity-0", "transition-opacity");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100", "transition-opacity");
    expect(image).not.toHaveClass("opacity-0");
  });

  it("shows a picture the browser already had without waiting for a load event", () => {
    reduceMotion(false);
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(480);
    tile();
    expect(screen.getByRole("img", { name: alt })).toHaveClass("opacity-100");
  });

  it("does not stay hidden when the picture fails, so its description can show", () => {
    reduceMotion(false);
    tile();
    const image = screen.getByRole("img", { name: alt });
    fireEvent.error(image);
    expect(image).toHaveClass("opacity-100");
  });

  it("fades the new picture in again when the photograph's address changes", () => {
    reduceMotion(false);
    const first = tile();
    fireEvent.load(screen.getByRole("img", { name: alt }));
    first.unmount();
    tile({ url: photoImagePath(id, "thumb", "v2") });
    expect(screen.getByRole("img", { name: alt })).toHaveClass("opacity-0");
  });

  it("skips the fade, and shows the picture straight away, when the visitor has asked for reduced motion", () => {
    reduceMotion(true);
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveClass("opacity-100");
    expect(image).not.toHaveClass("opacity-0");
    expect(image).not.toHaveClass("transition-opacity");
    expect(image.className).not.toMatch(/duration-|ease-/);
  });

  it("does not pulse the empty tile either under reduced motion", () => {
    reduceMotion(true);
    tile({ url: null });
    expect(screen.getByRole("button").querySelector("[class*='animate-pulse']")).toBeNull();
  });

  it("copes with a device that cannot say whether motion is wanted", () => {
    vi.stubGlobal("matchMedia", undefined);
    tile();
    expect(screen.getByRole("img", { name: alt })).toBeInTheDocument();
  });
});

describe("ArchiveTile accessibility", () => {
  it("has no accessibility violations, with a picture or without one", async () => {
    reduceMotion(false);
    const withPicture = tile({ lines: ["1998"] });
    expect(await axe(withPicture.container)).toHaveNoViolations();
    withPicture.unmount();
    const without = tile({ url: null });
    expect(await axe(without.container)).toHaveNoViolations();
  });
});

describe("ArchiveTile held for review", () => {
  it("marks a held photograph with the words 'Waiting for review', in the content file's words", () => {
    tile({ held: true });
    expect(screen.getByText(copy.archive.waitingForReview)).toBeInTheDocument();
  });

  it("puts nothing on a photograph that is not held", () => {
    tile({});
    tile({ held: false });
    expect(screen.queryByText(copy.archive.waitingForReview)).not.toBeInTheDocument();
  });

  it("names the label to screen readers too, even before the picture has an address", () => {
    tile({ held: true, url: null });
    expect(screen.getByRole("button", { name: `${alt}. ${copy.archive.waitingForReview}` })).toBeInTheDocument();
  });

  it("draws the label from the design tokens, large enough to read, and has no accessibility violations", async () => {
    const { container } = tile({ held: true });
    const label = screen.getByText(copy.archive.waitingForReview);
    expect(label).toHaveClass("text-small", "text-text", "bg-surface-raised", "border-border");
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|#[0-9a-f]{3,6}\b/i);
    expect(await axe(container)).toHaveNoViolations();
  });
});

