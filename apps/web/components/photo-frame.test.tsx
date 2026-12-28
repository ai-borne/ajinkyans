import { render, screen } from "@testing-library/react";
import { photoImagePath, photoVersion } from "@ajinkyans/core";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PhotoFrame } from "./photo-frame";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const alt = copy.archive.alt("1998");
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const changedAt = "2026-12-19T09:15:00.000001+00:00";
const version = photoVersion(updatedAt)!;

describe("PhotoFrame screen", () => {
  it("shows the 1600 pixel display file, not the original", () => {
    render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} updatedAt={updatedAt} />);
    const image = screen.getByRole("img", { name: alt });
    expect(image).toHaveAttribute("src", `/api/v1/photos/${id}/image/display?v=${version}`);
    expect(image).toHaveAttribute("width", "1600");
    expect(image).toHaveAttribute("height", "1200");
  });

  // A link to a bare picture file leaves an installed app: it opens a window with no app around it and no way back.
  it("is the picture alone: no link out of the app, and no address of the largest copy", () => {
    const { container } = render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} updatedAt={updatedAt} />);
    expect(screen.getByRole("img", { name: alt })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.innerHTML).not.toContain(photoImagePath(id, "master"));
  });

  it("loads a new address for the picture once the photograph's files have changed", () => {
    const { rerender } = render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} updatedAt={updatedAt} />);
    const before = screen.getByRole("img", { name: alt }).getAttribute("src");
    rerender(<PhotoFrame id={id} alt={alt} width={3072} height={4096} updatedAt={changedAt} />);
    const image = screen.getByRole("img", { name: alt });
    expect(image.getAttribute("src")).not.toBe(before);
    expect(image).toHaveAttribute("src", photoImagePath(id, "display", photoVersion(changedAt)));
  });

  it("keeps a four to three box for a photograph saved before sizes were kept", () => {
    render(<PhotoFrame id={id} alt={alt} width={null} height={null} updatedAt={null} />);
    const image = screen.getByRole("img", { name: alt });
    expect(image).not.toHaveAttribute("width");
    expect(image.className).toContain("aspect-[4/3]");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<PhotoFrame id={id} alt={alt} width={4096} height={3072} updatedAt={updatedAt} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
