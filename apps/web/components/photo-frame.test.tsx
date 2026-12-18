import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PhotoFrame } from "./photo-frame";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const alt = copy.archive.alt("1998");

describe("PhotoFrame screen", () => {
  it("shows the 1600 pixel display file, not the original", () => {
    render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} />);
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("src", `/api/v1/photos/${id}/image/display`);
    expect(image).toHaveAttribute("width", "1600");
    expect(image).toHaveAttribute("height", "1200");
  });

  it("offers the original as a small link, with its words from the content file", () => {
    render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} />);
    const link = screen.getByRole("link", { name: copy.photo.originalLabel });
    expect(link).toHaveTextContent(copy.photo.original);
    expect(link).toHaveAttribute("href", `/api/v1/photos/${id}/image/master`);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(copy.photo.originalLabel.startsWith(copy.photo.original)).toBe(true);
  });

  it("keeps a four to three box for a photograph saved before sizes were kept", () => {
    render(<PhotoFrame id={id} alt={alt} width={null} height={null} />);
    const image = screen.getByRole("img", { name: alt });
    expect(image).not.toHaveAttribute("width");
    expect(image.className).toContain("aspect-[4/3]");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
