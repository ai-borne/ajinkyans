import { render, screen, within } from "@testing-library/react";
import { axe } from "@/screen-test/axe";
import { describe, expect, it } from "vitest";
import { copy, DISCLAIMER } from "@/content/copy";
import { PUBLIC_PATHS } from "@/lib/public-paths";
import { SiteFooter } from "./site-footer";

describe("SiteFooter screen", () => {
  it("shows the independence disclaimer straight from the content file", () => {
    render(<SiteFooter />);
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it("links to the community rules and the privacy page, named from the content file", () => {
    render(<SiteFooter />);
    const links = screen.getByRole("navigation", { name: copy.footer.label });
    expect(within(links).getByRole("link", { name: copy.footer.rules })).toHaveAttribute("href", PUBLIC_PATHS.rules);
    expect(within(links).getByRole("link", { name: copy.footer.privacy })).toHaveAttribute("href", PUBLIC_PATHS.privacy);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<SiteFooter />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
