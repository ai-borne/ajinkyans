import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeUploadDoor } from "@/screen-test/fake-upload-door";
import { UploadFab } from "./upload-fab";

let pathname = "/archive";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

function fabOn(where: string) {
  pathname = where;
  const { door, Door } = fakeUploadDoor();
  return { door, ...render(<UploadFab />, { wrapper: Door }) };
}
const fab = () => screen.getByRole("link", { name: copy.profile.addPhotograph });

beforeEach(() => void (pathname = "/archive"));

describe("the floating Add button", () => {
  for (const [where, batchYear] of [["/archive", null], ["/batch/2001", 2001], ["/me", null]] as const) {
    it(`goes straight to the photographs over ${where}, with the batch shown there, and leaves the page where it is`, async () => {
      const { door } = fabOn(where);
      const followed = vi.fn((event: MouseEvent) => event.defaultPrevented);
      document.addEventListener("click", followed);
      await userEvent.setup().click(fab());
      document.removeEventListener("click", followed);
      expect(door.choose.mock.calls).toEqual([[batchYear]]);
      expect(door.open).not.toHaveBeenCalled();
      expect(followed).toHaveReturnedWith(true);
    });
  }

  it("leads to the same upload before the script is here", () => {
    fabOn("/batch/2001");
    expect(fab()).toHaveAttribute("href", "/me?add=1&batch=2001");
    expect(fab().querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("is not shown anywhere else", () => {
    for (const where of ["/settings", "/photo/abc", "/notifications", "/review"]) {
      const { container, unmount } = fabOn(where);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("floats above the tab bar and the home indicator on a phone, in the Add button's own colours, bigger than a finger needs", () => {
    fabOn("/archive");
    expect(fab()).toHaveClass("fixed", "fab-offset", "z-40", "bg-fab", "text-on-fab", "size-fab", "focus-visible:ring-2");
  });

  it("leaves room at the end of the page, so it never lies over the last photograph's buttons", () => {
    const { container } = fabOn("/me");
    expect(container.querySelector("[data-fab-room]")).toHaveClass("box-content", "h-fab", "pb-fab-gap");
    expect(container.querySelector("[data-fab-room]")).toHaveAttribute("aria-hidden", "true");
  });

  it("stands in a part of the page that a screen reader can name and jump to, for it is outside the page itself", () => {
    fabOn("/archive");
    expect(screen.getByRole("region", { name: copy.profile.addPhotograph })).toContainElement(fab());
  });

  it("passes the accessibility check", async () => {
    expect(await axe(fabOn("/archive").container)).toHaveNoViolations();
  });
});
