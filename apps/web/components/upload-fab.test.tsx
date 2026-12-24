import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { UploadFab } from "./upload-fab";

let pathname = "/archive";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

describe("UploadFab screen", () => {
  it("is shown on the Feed, named from the content file, and opens upload in Me", () => {
    pathname = "/archive";
    render(<UploadFab batchYear={null} />);
    const fab = screen.getByRole("link", { name: copy.profile.addPhotograph });
    expect(fab).toHaveAttribute("href", "/me?add=1");
    expect(fab.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("carries the Feed's batch along", () => {
    pathname = "/archive";
    render(<UploadFab batchYear={2001} />);
    expect(screen.getByRole("link", { name: copy.profile.addPhotograph })).toHaveAttribute("href", "/me?add=1&batch=2001");
  });

  it("is not shown anywhere else", () => {
    for (const where of ["/me", "/settings", "/batch/2001", "/photo/abc"]) {
      pathname = where;
      const { container, unmount } = render(<UploadFab batchYear={2001} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("floats above the tab bar and the home indicator on a phone, in the Add button's own colours, bigger than a finger needs", () => {
    pathname = "/archive";
    render(<UploadFab batchYear={null} />);
    expect(screen.getByRole("link", { name: copy.profile.addPhotograph })).toHaveClass(
      "fixed",
      "fab-offset",
      "z-40",
      "bg-fab",
      "text-on-fab",
      "size-fab",
      "focus-visible:ring-2",
    );
  });

  it("leaves room at the end of the list, so it never lies over the last photograph's buttons", () => {
    pathname = "/archive";
    const { container } = render(<UploadFab batchYear={null} />);
    expect(container.querySelector("[data-fab-room]")).toHaveClass("h-fab");
    expect(container.querySelector("[data-fab-room]")).toHaveAttribute("aria-hidden", "true");
  });

  it("passes the accessibility check", async () => {
    pathname = "/archive";
    const { container } = render(<UploadFab batchYear={null} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
