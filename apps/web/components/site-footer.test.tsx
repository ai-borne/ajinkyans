import { render, screen } from "@testing-library/react";
import { axe } from "@/screen-test/axe";
import { describe, expect, it } from "vitest";
import { DISCLAIMER } from "@/content/copy";
import { SiteFooter } from "./site-footer";

describe("SiteFooter screen", () => {
  it("shows the independence disclaimer straight from the content file", () => {
    render(<SiteFooter />);
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<SiteFooter />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
