import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { PageTitle } from "./page-title";
import { SectionTitle } from "./section-title";

describe("PageTitle and SectionTitle screens", () => {
  it("are the page's one heading and its sections' headings, each at its own size from the tokens", () => {
    render(
      <>
        <PageTitle>{copy.nav.settings}</PageTitle>
        <SectionTitle>{copy.settings.profile}</SectionTitle>
      </>,
    );
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.settings })).toHaveClass("text-title", "text-heading");
    expect(screen.getByRole("heading", { level: 2, name: copy.settings.profile })).toHaveClass("text-section", "text-heading");
  });

  it("keep the size when a screen adds its own classes, and take the id a section is named by", () => {
    render(<PageTitle className="max-sm:basis-full">{copy.nav.batch}</PageTitle>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("max-sm:basis-full", "text-title", "text-heading");
    render(<SectionTitle id="details">{copy.photo.details}</SectionTitle>);
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("id", "details");
  });

  it("have no accessibility violations", async () => {
    const { container } = render(
      <main>
        <PageTitle>{copy.nav.settings}</PageTitle>
        <SectionTitle>{copy.settings.profile}</SectionTitle>
      </main>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
