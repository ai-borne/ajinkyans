import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PublicHeader } from "./public-header";

describe("PublicHeader screen", () => {
  it("names the site, links home, and offers sign-in, with words from content/copy", () => {
    render(<PublicHeader />);
    expect(screen.getByRole("link", { name: copy.brand })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: copy.signIn })).toHaveAttribute("href", "/login");
  });

  it("offers nothing that needs a member: no menu, no sign-out, no add button", () => {
    render(<PublicHeader />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps both links at least 44px tall, for a thumb", () => {
    render(<PublicHeader />);
    for (const link of screen.getAllByRole("link")) expect(link).toHaveClass("min-h-touch");
  });

  it("passes the accessibility check", async () => {
    const { container } = render(<PublicHeader />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
