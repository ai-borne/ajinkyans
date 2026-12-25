import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DISCLAIMER } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PageShell } from "./page-shell";

describe("PageShell screen", () => {
  it("draws the header it is given, the page, then the independence notice", () => {
    render(
      <PageShell header={<header>site header</header>}>
        <main>the page</main>
      </PageShell>,
    );
    const order = [screen.getByText("site header"), screen.getByText("the page"), screen.getByText(DISCLAIMER)];
    order.forEach((node, i) => {
      if (i > 0) expect(order[i - 1]!.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it("draws the tab bar it is given after the notice, and works with no header and no tabs", () => {
    const { rerender } = render(
      <PageShell tabs={<nav aria-label="tabs">tab bar</nav>}>
        <main>the page</main>
      </PageShell>,
    );
    expect(screen.getByText("tab bar")).toBeInTheDocument();
    rerender(
      <PageShell>
        <main>the page</main>
      </PageShell>,
    );
    expect(screen.queryByText("tab bar")).not.toBeInTheDocument();
  });

  it("leaves the notice out where a screen has it elsewhere, as a member's does in Settings", () => {
    render(
      <PageShell footer={false}>
        <main>the page</main>
      </PageShell>,
    );
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("puts the page in the container that the home page's tighter spacing hooks into", () => {
    render(
      <PageShell>
        <main data-home="">the page</main>
      </PageShell>,
    );
    expect(screen.getByRole("main").parentElement).toHaveClass("peer", "has-[[data-home]]:min-h-0", "has-[[data-home]]:py-4");
  });

  it("makes the home page as tall as the screen, and gives the page itself the spare room, so its footer is at the bottom", () => {
    const { container } = render(
      <PageShell>
        <main data-home="">the page</main>
      </PageShell>,
    );
    expect(container.firstElementChild).toHaveClass("has-[[data-home]]:min-h-svh", "has-[[data-home]]:flex-col");
    expect(screen.getByRole("main").parentElement).toHaveClass("has-[[data-home]]:grow");
  });

  it("passes a class through to its outer box, so the member layout can leave room for the tab bar", () => {
    const { container } = render(
      <PageShell className="max-md:pb-tab-bar">
        <main>the page</main>
      </PageShell>,
    );
    expect(container.firstElementChild).toHaveClass("max-md:pb-tab-bar");
  });

  it("passes the accessibility check", async () => {
    const { container } = render(
      <PageShell header={<header>site header</header>}>
        <main>the page</main>
      </PageShell>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
