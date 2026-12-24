import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RootNotFound from "@/app/not-found";
import { PageShell } from "@/components/page-shell";
import { copy, DISCLAIMER } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import NotFound from "./not-found";

// A missing photograph, or a batch that cannot be. The member layout has already drawn the header, the footer and the tabs.
const inTheMemberFrame = () =>
  render(
    <PageShell header={<header>the member's header</header>}>
      <NotFound />
    </PageShell>,
  );

describe("the member screens' not-found page", () => {
  it("says so and leads home, inside the one header and the one footer already there", () => {
    inTheMemberFrame();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getAllByText(DISCLAIMER)).toHaveLength(1);
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1, name: copy.notFound })).toBeInTheDocument();
    expect(main.getByRole("link", { name: copy.returnHome })).toHaveAttribute("href", "/");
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
