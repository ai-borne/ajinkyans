import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { axe } from "@/screen-test/axe";
import Page, { metadata } from "./page";

// The real page: static, public, and drawn from the content files alone.
const words = copy.privacy;

describe("privacy page", () => {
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

  it("tells members they can delete their own account in Settings, using the button's real label", () => {
    render(<Page />);
    const choices = words.sections.find((section) => section.title === "Your choices");
    expect(choices?.body).toContain(copy.settings.deleteAccount.open);
    expect(choices?.body).not.toMatch(/deleted, write to us/i);
  });

  it("names the visitor counter, what it notes, and where it does not run", () => {
    render(<Page />);
    const counter = words.sections.find((section) => section.title === "Counting visits");
    expect(counter?.body).toMatch(/Cloudflare Web Analytics/);
    expect(counter?.body).toMatch(/no cookie/);
    expect(counter?.body).toMatch(/family link/);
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
