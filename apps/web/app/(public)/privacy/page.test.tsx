import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EDGE_PHOTO_SECONDS } from "@/lib/edge-photos";
import { PHOTO_LINK_SECONDS } from "@/lib/photo-link";
import { ADMIN_RECORD_DAYS, DEVICE_PHOTO_DAYS, DEVICE_PHOTO_LIMITS, FAMILY_IMAGE_SECONDS, UNFINISHED_SIGN_OUT_DAYS } from "@ajinkyans/core";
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

  it("says when a member is emailed about a tag, and that the email names who tagged them, in the words Sunil approved", () => {
    expect(words.sections.find((section) => section.title === "Emails")?.body).toContain(
      "When someone tags your school number we may email you to say so, with the name of the member who tagged you, unless you have blocked them.",
    );
  });

  it("says that a member can switch the tag emails off, and where, in the words Sunil approved", () => {
    expect(words.sections.find((section) => section.title === "Emails")?.body).toContain(
      `You can switch these emails off in Settings, under ${copy.settings.emails.title}. We send no other emails and no marketing.`,
    );
    const kept = words.sections.find((section) => section.title === "What we keep")?.body ?? "";
    expect(kept).toContain("Your likes, the notices sent to you, any reports you send or members you block, and whether you want tag emails.");
  });

  it("names the visitor counter, what it notes, and where it does not run", () => {
    render(<Page />);
    const counter = words.sections.find((section) => section.title === "Counting visits");
    expect(counter?.body).toMatch(/Cloudflare Web Analytics/);
    expect(counter?.body).toMatch(/no cookie/);
    expect(counter?.body).toMatch(/family link/);
  });

  it("says that Cloudflare may keep a copy of a viewed photograph, for as long as the app really asks it to", () => {
    expect(EDGE_PHOTO_SECONDS).toBe(24 * 60 * 60);
    const photographs = words.sections.find((section) => section.title === "Photographs")?.body ?? "";
    expect(photographs).toContain("Cloudflare may keep a copy of a photograph for up to a day after it is viewed");
    expect(photographs).toContain("only ever sent to a signed-in member");
  });

  it("says what is kept on the member's device, how much, for how long, and when it goes, with the numbers the app really uses", () => {
    render(<Page />);
    const kept = words.sections.find((section) => section.title === copy.settings.devicePhotos.title)?.body ?? "";
    for (const limit of Object.values(DEVICE_PHOTO_LIMITS)) expect(kept).toContain(limit.toLocaleString("en-IN"));
    expect(kept).toContain(`${DEVICE_PHOTO_DAYS} days`);
    for (const goes of [/sign out/, /account is deleted/, /another member signs in/, /Settings/, /never the original/]) expect(kept).toMatch(goes);
    expect(kept).toMatch(/family link.*at most an hour/);
    expect(FAMILY_IMAGE_SECONDS).toBe(60 * 60);
  });

  it("says that the database is copied too, and when a deleted account has left those copies, in the words Sunil approved", () => {
    const copies = words.sections.find((section) => section.title.startsWith("Copies"))?.body ?? "";
    expect(copies).toContain(
      "Once a week we also make an encrypted copy of the archive's records, such as names, email addresses, tags and the words under photographs. When you delete your account, your details have left those copies too within 40 days.",
    );
  });

  it("says how long a photograph an admin took down is kept, and that it goes at once with its member's account, in the words Sunil approved", () => {
    const copies = words.sections.find((section) => section.title.startsWith("Copies"))?.body ?? "";
    expect(copies).toContain(
      "A photograph that an admin takes down is kept for 180 days, where no member can see it, in case the law asks for it, and is then deleted in the same way, unless you delete your account, when it is deleted at once.",
    );
  });

  it("says that the time of each photograph added is noted, why, for how long, and when it goes, in the words Sunil approved", () => {
    const photographs = words.sections.find((section) => section.title === "Photographs")?.body ?? "";
    expect(photographs).toContain(
      "When you add a photograph we note the time, so that a stolen account cannot flood the archive. We count one day. Older notes are cleared the next time you add a photograph, and all of them when you delete your account.",
    );
  });

  it("says what is kept of a vouch, of what admins do and of how much a member reads, for how long, and what a deleted account leaves, in the words Sunil approved", () => {
    const kept = words.sections.find((section) => section.title === "What we keep")?.body ?? "";
    expect(kept).toContain("If another member vouches for you, we keep who it was, with a scrambled form of the internet address they used.");
    expect(kept).toContain(
      "When an admin lets through or takes down a photograph, removes another member's tag, decides on a report, or becomes an admin, we note who, what and when. We keep that note for one year. If your account is deleted, you are taken out of it.",
    );
    expect(ADMIN_RECORD_DAYS).toBe(365);
    expect(kept).toContain(
      "So that nobody can copy the list of members, we count how many pages of photographs and names your account opens in an hour. We keep only the latest hour's count and when it was last unusually high, and both go with your account.",
    );
  });

  it("says what is kept when a member takes their own tag off, and what is counted against misuse, in the words Sunil approved", () => {
    const kept = words.sections.find((section) => section.title === "What we keep")?.body ?? "";
    expect(kept).toContain(
      "When you take your own tag off a photograph, we keep a note so that nobody else can put it back; no other member can see it, and it goes when you tag yourself there again, when the photograph is deleted, or with your account.",
    );
    expect(kept).toContain(
      "To prevent misuse, we also count the tags you remove in an hour, and the tag emails you cause, the tag emails you get and the members you vouch for in a day; we keep only the latest counts, and they go with your account.",
    );
  });

  it("says who can see the archive, and from when, in the words Sunil approved", () => {
    expect(words.sections.find((section) => section.title === "Who can see it")?.body).toContain(
      "Only members who are signed in can see photographs, names, school numbers and tags. A new member can see them as soon as they have joined, before another member has confirmed that they were at the school.",
    );
  });

  it("says what can be left of a photograph that was removed, and for how long, in the words Sunil approved", () => {
    const copies = words.sections.find((section) => section.title.startsWith("Copies"))?.body ?? "";
    expect(copies).toContain(
      "When you remove a photograph, it leaves the archive at once, and its files are deleted 7 days later. A member who had just been looking at it may still be able to open it for a few minutes. A copy that the app kept on a member's phone or computer goes when the app there learns that the photograph is gone, or after 30 days at most. If a member saved a photograph for themselves, we cannot take that back.",
    );
    // "A few minutes" is the life of a photograph's signed address.
    expect(PHOTO_LINK_SECONDS).toBeLessThanOrEqual(5 * 60);
  });

  it("names the cookie of a sign-out that could not be finished, for as long as it is really kept, in the words Sunil approved", () => {
    expect(UNFINISHED_SIGN_OUT_DAYS).toBe(30);
    expect(words.sections.find((section) => section.title === "Cookies")?.body).toContain(
      "If a sign-out could not be finished on all your devices, one remembers that for up to 30 days, so that the app can try again.",
    );
  });

  it("says, among the services, where an error report goes and what is not in it", () => {
    const services = words.sections.find((section) => section.title === "The services we use")?.body ?? "";
    expect(services).toContain(
      "When something in the app breaks, an error report with no photographs or personal details goes to Sentry, which stores it in the United States, so that we can fix it.",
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
