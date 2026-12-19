import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { settingsBlocks, settingsSections, type SettingsSection } from "./settings-sections.ts";

const alumnus = { role: "alumnus", vouchingEnabled: false };
const ids = (input: Parameters<typeof settingsSections>[0]) => settingsSections(input).map((section) => section.id);
// Every role but admin that the database type lists, a retired one included, and two it never holds.
const nonAdmins = [...profileRoles.filter((value) => value !== "admin"), "founder", ""];

describe("settings sections", () => {
  it("gives every member Profile, Appearance and Account, with the titles from the content file", () => {
    assert.deepEqual(settingsSections(alumnus), [
      { kind: "profile", id: "profile", title: copy.settings.profile },
      { kind: "appearance", id: "appearance", title: copy.settings.appearance },
      { kind: "account", id: "account", title: copy.settings.account, signOut: copy.signOut },
    ] satisfies SettingsSection[]);
  });

  it("adds Directory only while vouching is on", () => {
    assert.deepEqual(ids({ ...alumnus, vouchingEnabled: true }), ["profile", "appearance", "directory", "account"]);
    const directory = settingsSections({ ...alumnus, vouchingEnabled: true }).find((section) => section.id === "directory");
    assert.deepEqual(directory, { kind: "link", id: "directory", title: copy.nav.directory, href: "/directory" });
    assert.equal(ids(alumnus).includes("directory"), false);
  });

  it("gives an admin Review and the Admin section, and no other place", () => {
    const sections = settingsSections({ ...alumnus, role: "admin" });
    assert.deepEqual(
      sections.map((section) => section.id),
      ["profile", "appearance", "review", "admin", "account"],
    );
    assert.deepEqual(sections.find((section) => section.id === "review"), { kind: "link", id: "review", title: copy.nav.review, href: "/review" });
  });

  it("gives every other role neither Review nor the Admin section", () => {
    for (const role of nonAdmins) {
      for (const vouchingEnabled of [false, true]) {
        const found = ids({ role, vouchingEnabled });
        assert.equal(found.includes("review") || found.includes("admin"), false, `${role} ${vouchingEnabled}`);
      }
    }
  });

  it("gives an admin, and only an admin, the Admin section that replaces the family link", () => {
    const admin = settingsSections({ ...alumnus, role: "admin" }).find((section) => section.id === "admin");
    assert.deepEqual(admin, { kind: "admin", id: "admin", title: copy.settings.admin });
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
    assert.deepEqual(hrefs, ["/directory", "/review"]);
  });
});

describe("settings blocks, what the page draws", () => {
  it("puts the role's pages together in one named list, where the first of them falls, and leaves the rest as they are", () => {
    const blocks = settingsBlocks({ role: "admin", vouchingEnabled: true });
    assert.deepEqual(
      blocks.map((block) => block.kind),
      ["profile", "appearance", "places", "admin", "account"],
    );
    const places = blocks.find((block) => block.kind === "places");
    assert.deepEqual(places, {
      kind: "places",
      id: "places",
      title: copy.settings.places,
      links: [
        { kind: "link", id: "directory", title: copy.nav.directory, href: "/directory" },
        { kind: "link", id: "review", title: copy.nav.review, href: "/review" },
      ],
    });
  });

  it("has no list of places for a member whose role opens none", () => {
    assert.deepEqual(
      settingsBlocks(alumnus).map((block) => block.kind),
      ["profile", "appearance", "account"],
    );
  });
});
