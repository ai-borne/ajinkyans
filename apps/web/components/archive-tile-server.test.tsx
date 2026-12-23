import { fireEvent, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { openFromServer } from "@/screen-test/open-from-server";
import { ArchiveTile } from "./archive-tile";

// A tile the server drew: its picture may be on the screen long before the page's script is, so it must never wait for one.
const tile = (url: string) => (
  <ul>
    <ArchiveTile url={url} size={{ width: 480, height: 360 }} placeholder="placeholder-1" alt="A photograph" onOpen={vi.fn()} />
  </ul>
);

describe("ArchiveTile drawn by the server", () => {
  it("is in the server's HTML with its picture in sight", () => {
    const html = renderToString(tile("/one"));
    expect(html).toContain('src="/one"');
    expect(html).toContain("opacity-100");
    expect(html).not.toMatch(/opacity-0|transition-opacity/);
  });

  it("stays in sight when the script arrives before the picture does, and when the picture then loads", () => {
    const complaints = vi.spyOn(console, "error").mockImplementation(() => undefined);
    openFromServer(tile("/one"));
    const image = screen.getByRole("img");
    expect(image).toHaveClass("opacity-100");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
    expect(complaints).not.toHaveBeenCalled();
  });
});
