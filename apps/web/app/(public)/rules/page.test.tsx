import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { axe } from "@/screen-test/axe";
import Page, { metadata } from "./page";

// The real page: static, public, and drawn from the content files alone.
const words = copy.rules;

describe("rules page", () => {
  it("is titled, introduced and divided into sections, every word from the content file", () => {
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1, name: words.title })).toBeInTheDocument();
    expect(screen.getByText(words.lede)).toBeInTheDocument();
    for (const section of words.sections) {
      expect(screen.getByRole("heading", { level: 2, name: section.title })).toBeInTheDocument();
      expect(screen.getByText(section.body)).toBeInTheDocument();
    }
    expect(metadata.title).toBe(words.title);
    expect(metadata.description).toBe(words.metaDescription);
  });

  it("says how to take a tag off, who can, and what happens then, in the words Sunil approved", () => {
    expect(words.sections.find((section) => section.title === "Tag carefully")?.body).toBe(
      "Tag only school numbers you are sure of. A tag tells that member they are in the photograph. To take a tag off, open the photograph's details and press the cross beside the name. You can remove a tag of yourself, a tag you added, and any tag on a photograph you posted. Admins can remove any tag. If you take your own tag off, nobody else can put it back on that photograph.",
    );
  });

  it("says that a photograph once seen can be kept, before anybody posts one, in the words Sunil approved", () => {
    expect(words.sections.find((section) => section.title === "Keep it private")?.body).toBe(
      "Photographs here are for members, and for families you share the family link with. Do not copy them elsewhere without the consent of the people in them. A member who has seen a photograph can keep a copy of it, even after it is removed, so post only what you are happy for other members to have.",
    );
  });

  it("offers the one contact address from content/contact.ts as a mailto: link", () => {
    render(<Page />);
    expect(screen.getByText(words.contact, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: CONTACT_EMAIL })).toHaveAttribute("href", contactHref);
  });

  it("passes the accessibility check", async () => {
    const { container } = render(<Page />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
