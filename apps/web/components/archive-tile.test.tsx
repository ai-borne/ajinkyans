import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THUMB_MAX_EDGE, photoImagePath } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { PLACEHOLDER_TONES } from "@/lib/photo-placeholder";
import { axe } from "@/screen-test/axe";
import { TILE_SIZE } from "@/view-models/photo-images";
import { AT_ONCE_MS } from "@/view-models/use-tile-reveal";
import { ArchiveTile } from "./archive-tile";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const alt = copy.archive.alt("1998");

function tile(props: Partial<React.ComponentProps<typeof ArchiveTile>> = {}) {
  return render(
    <ul>
      <ArchiveTile
        url={photoImagePath(id, "thumb")}
        size={TILE_SIZE}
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

  it("shows a small stack with the count for a post of several photographs, and says so in its name", async () => {
    const { container } = tile({ count: 5 });
    expect(container.querySelector("[data-stack-badge]")).toHaveTextContent("5");
    expect(screen.getByRole("button", { name: copy.post.named([alt, copy.post.photographs(5)]) })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows no stack for one photograph, and both marks for a post that is also waiting", () => {
    const { container, unmount } = tile({ count: 1 });
    expect(container.querySelector("[data-stack-badge]")).toBeNull();
    expect(screen.getByRole("button", { name: alt })).toBeInTheDocument();
    unmount();
    const both = tile({ count: 2, held: true });
    expect(both.container.querySelectorAll("[data-stack-badge], [data-held-badge]")).toHaveLength(2);
    expect(screen.getByRole("button")).toHaveAccessibleName(copy.post.named([alt, copy.post.photographs(2), copy.archive.waitingForReview]));
  });

  it("opens the photograph when the tile is pressed", async () => {
    const onOpen = vi.fn();
    tile({ onOpen });
    await userEvent.setup().click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("shows no caption under the picture: the details are in the viewer", () => {
    tile();
    expect(screen.getByRole("listitem")).toHaveTextContent(/^$/);
    expect(screen.getByRole("listitem").querySelectorAll("span.grid, p")).toHaveLength(0);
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

  it("is a square, so its box is known before any picture has loaded", () => {
    tile();
    expect(screen.getByRole("listitem")).toHaveClass("aspect-square");
    expect(screen.getByRole("button")).toHaveClass("size-full");
  });

  it("holds the same square, with the same words for a screen reader, when the photograph has no address yet", () => {
    tile({ url: null });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveClass("aspect-square");
    expect(screen.getByRole("button", { name: alt })).toBeInTheDocument();
  });

  it("fills the square with the picture, cropping its edges rather than leaving bars", () => {
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveClass("object-cover", "h-full", "w-full");
    expect(image).not.toHaveClass("object-contain");
  });

  it("has square corners and no gap of its own, so the grid's thin gap is the only space between tiles", () => {
    tile();
    expect(screen.getByRole("listitem").className).not.toMatch(/rounded|\bm[xy]?-|\bp[xy]?-/);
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
  it("starts see-through and fades in a picture that had to come over the line", () => {
    reduceMotion(false);
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000);
    tile();
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveClass("opacity-0", "transition-opacity");
    now.mockReturnValue(1_000 + AT_ONCE_MS);
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100", "transition-opacity");
    expect(image).not.toHaveClass("opacity-0");
  });

  // Coming back to a tab, every picture is on the phone already. A fade there is only a wait.
  it("shows a picture that is there at once with no fade", () => {
    reduceMotion(false);
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000);
    tile();
    const image = screen.getByRole("img", { name: alt });
    now.mockReturnValue(1_000 + AT_ONCE_MS - 1);
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
    expect(image.className).not.toMatch(/transition-|duration-|ease-/);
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
    const withPicture = tile();
    expect(await axe(withPicture.container)).toHaveNoViolations();
    withPicture.unmount();
    const without = tile({ url: null });
    expect(await axe(without.container)).toHaveNoViolations();
  });
});

describe("ArchiveTile held for review", () => {
  it("marks a held photograph with an icon, and says 'Waiting for review' in the tile's name for screen readers", () => {
    tile({ held: true });
    const badge = document.querySelector("[data-held-badge]");
    expect(badge?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button")).toHaveAccessibleName(`${alt}. ${copy.archive.waitingForReview}`);
    expect(screen.getByRole("img", { name: alt })).toBeInTheDocument();
  });

  it("puts nothing on a photograph that is not held", () => {
    tile({});
    tile({ held: false });
    for (const button of screen.getAllByRole("button")) expect(button).toHaveAccessibleName(alt);
    expect(document.querySelector("[data-held-badge]")).toBeNull();
  });

  it("names the label to screen readers too, even before the picture has an address", () => {
    tile({ held: true, url: null });
    expect(screen.getByRole("button", { name: `${alt}. ${copy.archive.waitingForReview}` })).toBeInTheDocument();
  });

  it("draws the badge from the design tokens and has no accessibility violations", async () => {
    const { container } = tile({ held: true });
    const badge = container.querySelector("[data-held-badge]");
    expect(badge).toHaveClass("text-text", "bg-surface-raised", "border-border-subtle");
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|#[0-9a-f]{3,6}\b/i);
    expect(await axe(container)).toHaveNoViolations();
  });
});
