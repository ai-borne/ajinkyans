import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { copy, DISCLAIMER } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { MEMBER_PATHS } from "./member-nav.ts";
import { PUBLIC_PATHS } from "./public-paths.ts";
import { settingsBlocks, settingsSections, type SettingsSection } from "./settings-sections.ts";

const alumnus = { role: "alumnus", vouchingEnabled: false };
const ids = (input: Parameters<typeof settingsSections>[0]): string[] => settingsSections(input).map((section) => section.id);
// Every role but admin that the database type lists, a retired one included, and two it never holds.
const nonAdmins = [...profileRoles.filter((value) => value !== "admin"), "founder", ""];

describe("settings sections", () => {
  const blocked: SettingsSection = { kind: "blocked", id: "blocked", title: copy.block.listTitle };
  const devicePhotos: SettingsSection = { kind: "device-photos", id: "device-photos", title: copy.settings.devicePhotos.title };
  const familyLinks: SettingsSection = { kind: "family-links", id: "family-links", title: copy.shared.linksTitle };
  const help: SettingsSection = {
    kind: "help",
    id: "help",
    title: copy.settings.help,
    links: [
      { id: "rules", title: copy.rules.title, href: PUBLIC_PATHS.rules },
      { id: "privacy", title: copy.privacy.title, href: PUBLIC_PATHS.privacy },
    ],
    contact: { label: copy.settings.contact, address: CONTACT_EMAIL, href: contactHref },
    // A member's screens have no footer, so the notice every other page has at its foot is here.
    notice: DISCLAIMER,
  };

  it("gives every member Profile, Appearance, Photos on this device, Blocked members, Family links, Rules and privacy, and Account, with words from the content files", () => {
    assert.deepEqual(settingsSections(alumnus), [
      { kind: "profile", id: "profile", title: copy.settings.profile },
      { kind: "appearance", id: "appearance", title: copy.settings.appearance },
      devicePhotos,
      blocked,
      familyLinks,
      help,
      { kind: "account", id: "account", title: copy.settings.account, signOut: copy.signOut },
    ] satisfies SettingsSection[]);
  });

  it("gives every role, an admin included, the blocked list, their own family links and the rules, privacy and contact section", () => {
    for (const role of [...nonAdmins, "admin"]) {
      for (const vouchingEnabled of [false, true]) {
        const sections = settingsSections({ role, vouchingEnabled });
        assert.deepEqual(sections.find((section) => section.id === "device-photos"), devicePhotos);
        assert.deepEqual(sections.find((section) => section.id === "blocked"), blocked);
        assert.deepEqual(sections.find((section) => section.id === "family-links"), familyLinks);
        assert.deepEqual(sections.find((section) => section.id === "help"), help);
      }
    }
  });

  it("adds Directory only while vouching is on", () => {
    assert.deepEqual(ids({ ...alumnus, vouchingEnabled: true }), ["profile", "appearance", "device-photos", "blocked", "family-links", "directory", "help", "account"]);
    const directory = settingsSections({ ...alumnus, vouchingEnabled: true }).find((section) => section.id === "directory");
    assert.deepEqual(directory, { kind: "link", id: "directory", title: copy.nav.directory, href: "/directory" });
    assert.equal(ids(alumnus).includes("directory"), false);
  });

  it("gives an admin Review, and no other place; there is no Admin section now the old family link cannot be replaced", () => {
    const sections = settingsSections({ ...alumnus, role: "admin" });
    assert.deepEqual(
      sections.map((section) => section.id),
      ["profile", "appearance", "device-photos", "blocked", "family-links", "review", "help", "account"],
    );
    assert.deepEqual(sections.find((section) => section.id === "review"), { kind: "link", id: "review", title: copy.nav.review, href: MEMBER_PATHS.review });
  });

  it("gives every other role no Review, and nobody an Admin section", () => {
    for (const role of nonAdmins) {
      for (const vouchingEnabled of [false, true]) {
        const found = ids({ role, vouchingEnabled });
        assert.equal(found.includes("review") || found.includes("admin"), false, `${role} ${vouchingEnabled}`);
      }
    }
    assert.equal(ids({ role: "admin", vouchingEnabled: true }).includes("admin"), false);
  });

  it("always ends with Account, which holds Sign out, for every role and setting", () => {
    for (const role of [...nonAdmins, "admin"]) {
      for (const vouchingEnabled of [false, true]) {
        const sections = settingsSections({ role, vouchingEnabled });
        const last = sections.at(-1);
        assert.equal(last?.kind, "account");
        assert.equal(last?.kind === "account" ? last.signOut : "", copy.signOut);
        assert.equal(sections.filter((section) => section.kind === "account").length, 1);
      }
    }
  });

  it("links only to pages that check the member again on the server, and never to /admin", () => {
    const all = settingsSections({ role: "admin", vouchingEnabled: true });
    const hrefs = all.flatMap((section) => (section.kind === "link" ? [section.href] : []));
    assert.deepEqual(hrefs, ["/directory", MEMBER_PATHS.review]);
  });

  it("links the help section only to the public rules and privacy pages", () => {
    const section = settingsSections(alumnus).find((found) => found.kind === "help");
    assert.deepEqual(section?.kind === "help" ? section.links.map((link) => link.href) : [], [PUBLIC_PATHS.rules, PUBLIC_PATHS.privacy]);
  });
});

describe("settings blocks, what the page draws", () => {
  it("puts the role's pages together in one named list, where the first of them falls, and leaves the rest as they are", () => {
    const blocks = settingsBlocks({ role: "admin", vouchingEnabled: true });
    assert.deepEqual(
      blocks.map((block) => block.kind),
      ["profile", "appearance", "device-photos", "blocked", "family-links", "places", "help", "account"],
    );
    const places = blocks.find((block) => block.kind === "places");
    assert.deepEqual(places, {
      kind: "places",
      id: "places",
      title: copy.settings.places,
      links: [
        { kind: "link", id: "directory", title: copy.nav.directory, href: "/directory" },
        { kind: "link", id: "review", title: copy.nav.review, href: MEMBER_PATHS.review },
      ],
    });
  });

  it("has no list of places for a member whose role opens none", () => {
    assert.deepEqual(
      settingsBlocks(alumnus).map((block) => block.kind),
      ["profile", "appearance", "device-photos", "blocked", "family-links", "help", "account"],
    );
  });
});
