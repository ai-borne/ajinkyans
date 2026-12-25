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

  it("look the same when the title is not the page's own, and are then no first heading", () => {
    render(<PageTitle as="h2">{copy.settings.profile}</PageTitle>);
    expect(screen.getByRole("heading", { level: 2 })).toHaveClass("text-title", "text-heading");
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });

  it("carry the heading style themselves when they are no heading at all, since only headings are given it", () => {
    render(<PageTitle as="p">{copy.nav.settings}</PageTitle>);
    expect(screen.getByText(copy.nav.settings)).toHaveClass("type-heading", "text-title", "text-heading");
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
