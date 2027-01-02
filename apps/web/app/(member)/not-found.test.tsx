import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RootNotFound from "@/app/not-found";
import { PageShell } from "@/components/page-shell";
import { copy, DISCLAIMER } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import NotFound from "./not-found";

let path = "/batch/3000";
let photos = fakeDevicePhotos();
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));
beforeEach(() => {
  path = "/batch/3000";
  photos = fakeDevicePhotos();
});

// A missing photograph, or a batch that cannot be. The member layout has already drawn the header and the tabs.
const inTheMemberFrame = () =>
  render(
    <PageShell header={<header>the member's header</header>} footer={false}>
      <NotFound />
    </PageShell>,
  );

describe("the member screens' not-found page", () => {
  it("says so and leads home, inside the one header already there", () => {
    inTheMemberFrame();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1, name: copy.notFound })).toBeInTheDocument();
    expect(main.getByRole("link", { name: copy.returnHome })).toHaveAttribute("href", "/");
  });

  it("wipes the phone's copy of a photograph whose page is not there", () => {
    const { unmount } = inTheMemberFrame();
    expect(photos.forget).not.toHaveBeenCalled();
    unmount();
    path = "/photo/7d3f5a52-0c2e-4f6e-9a55-000000000001";
    inTheMemberFrame();
    expect(photos.forget.mock.calls).toEqual([["7d3f5a52-0c2e-4f6e-9a55-000000000001"]]);
  });

  it("offers nobody a sign-in, since whoever sees it is most likely signed in", () => {
    inTheMemberFrame();
    expect(screen.queryByRole("link", { name: copy.signIn })).not.toBeInTheDocument();
  });

  it("passes the accessibility check", async () => {
    const { container } = inTheMemberFrame();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("the not-found page of an address that is no page at all", () => {
  it("brings the public header and the footer itself, and says the same words", () => {
    render(<RootNotFound />);
    expect(within(screen.getByRole("banner")).getByRole("link", { name: copy.signIn })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: copy.notFound })).toBeInTheDocument();
    expect(screen.getAllByText(DISCLAIMER)).toHaveLength(1);
  });
});
