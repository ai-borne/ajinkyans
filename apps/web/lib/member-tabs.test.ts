import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { memberNav, memberTabs, type MemberTab } from "./member-nav.ts";

describe("member tabs", () => {
  const member = { member: true, passoutYear: 2001, pathname: "/archive" };

  function tab(id: MemberTab["id"], label: string, href: string, current = false): MemberTab {
    return { id, label, href, current };
  }

  it("gives a member Archive, Add, Batch, and Me, in that order, from the content file", () => {
    assert.deepEqual(memberTabs(member), [
      tab("archive", copy.nav.archive, "/archive", true),
      tab("add", copy.nav.add, "/upload"),
      tab("batch", copy.nav.batch, "/batch/2001"),
      tab("me", copy.nav.me, "/me"),
    ]);
    assert.deepEqual([copy.nav.archive, copy.nav.add, copy.nav.batch, copy.nav.me], ["Archive", "Add", "Batch", "Me"]);
  });

  it("gives no tabs to anyone who is not a member yet", () => {
    assert.deepEqual(memberTabs({ ...member, member: false }), []);
  });

  it("keeps the admin and captain links, and the menu's other links, out of the tabs", () => {
    const hrefs = memberTabs(member).map((item) => item.href);
    for (const outside of ["/review", "/admin", "/directory", "/notifications"]) assert.equal(hrefs.includes(outside), false);
    const adminMenu = memberNav({ role: "admin", vouchingEnabled: true, unread: 3, pathname: "/archive", captainReview: false }).menu;
    assert.equal(adminMenu.some((item) => item.id === "captains"), true);
    assert.equal(memberTabs(member).some((item) => ["captains", "review"].includes(item.id)), false);
  });

  it("marks exactly the tab for the page the member is on", () => {
    const current = (pathname: string) => memberTabs({ ...member, pathname }).filter((item) => item.current).map((item) => item.id);
    assert.deepEqual(current("/archive"), ["archive"]);
    assert.deepEqual(current("/upload"), ["add"]);
    assert.deepEqual(current("/batch/2001"), ["batch"]);
    assert.deepEqual(current("/me"), ["me"]);
    assert.deepEqual(current("/photo/abc"), []);
    assert.deepEqual(current("/batch/1999"), []);
  });

  it("points Batch at the member's own pass-out year, and leaves it out when that year is not a valid batch", () => {
    assert.equal(memberTabs({ ...member, passoutYear: 1987 }).find((item) => item.id === "batch")?.href, "/batch/1987");
    for (const passoutYear of [null, 1800, 3000]) {
      assert.deepEqual(
        memberTabs({ ...member, passoutYear }).map((item) => item.id),
        ["archive", "add", "me"],
      );
    }
  });
});

describe("tab bar boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("hides the header's Add button on a phone, where the Add tab is, and keeps the Menu there", () => {
    const header = readFileSync(join(root, "components/site-header.tsx"), "utf8");
    assert.match(header, /max-md:hidden/);
    assert.match(header, /<SiteMenu/);
  });

  it("is drawn by the member layout for members only, and leaves room for itself under the page", () => {
    const layout = readFileSync(join(root, "app/(member)/layout.tsx"), "utf8");
    assert.match(layout, /<BottomTabs member=\{open\}/);
    assert.match(layout, /pb-tab-bar/);
  });
});
