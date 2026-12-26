import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { inSettings, memberTabs, type MemberTab } from "./member-nav.ts";

describe("member tabs", () => {
  const member = { member: true, passoutYear: 2001, pathname: "/archive" };

  function tab(id: MemberTab["id"], label: string, href: string, current = false): MemberTab {
    return { id, label, href, current };
  }

  it("gives a member Feed, Batch and Me, in that order, from the content file", () => {
    assert.deepEqual(memberTabs(member), [
      tab("feed", copy.nav.feed, "/archive", true),
      tab("batch", copy.nav.batch, "/batch/2001"),
      tab("me", copy.nav.me, "/me"),
    ]);
    assert.deepEqual([copy.nav.feed, copy.nav.batch, copy.nav.me], ["Feed", "Batch", "Me"]);
  });

  it("has no Add tab: adding a photograph starts from the Feed's button or from Me", () => {
    const ids: string[] = memberTabs(member).map((item) => item.id);
    assert.equal(ids.includes("add"), false);
    assert.equal(memberTabs(member).some((item) => item.href.startsWith("/upload")), false);
  });

  it("gives no tabs to anyone who is not a member yet", () => {
    assert.deepEqual(memberTabs({ ...member, member: false }), []);
  });

  it("never makes a tab of Settings, which the avatar opens, or of the review, admin, directory or notices pages", () => {
    const hrefs = memberTabs(member).map((item) => item.href);
    for (const outside of ["/settings", "/review", "/admin", "/directory", "/notifications"]) assert.equal(hrefs.includes(outside), false, outside);
  });

  it("marks exactly the tab for the page the member is on", () => {
    const current = (pathname: string) => memberTabs({ ...member, pathname }).filter((item) => item.current).map((item) => item.id);
    assert.deepEqual(current("/archive"), ["feed"]);
    assert.deepEqual(current("/batch/2001"), ["batch"]);
    assert.deepEqual(current("/me"), ["me"]);
    assert.deepEqual(current("/settings"), []);
    assert.deepEqual(current("/photo/abc"), []);
    assert.deepEqual(current("/notifications"), []);
  });

  it("marks Batch on any batch's page, not only the member's own, and not on a look-alike address", () => {
    const current = (pathname: string) => memberTabs({ ...member, pathname }).filter((item) => item.current).map((item) => item.id);
    assert.deepEqual(current("/batch/1998"), ["batch"]);
    assert.deepEqual(current("/batch"), ["batch"]);
    assert.deepEqual(current("/batches"), []);
  });

  it("points Batch at the member's own pass-out year, and leaves it out when that year is not a valid batch", () => {
    assert.equal(memberTabs({ ...member, passoutYear: 1987 }).find((item) => item.id === "batch")?.href, "/batch/1987");
    for (const passoutYear of [null, 1800, 3000]) {
      assert.deepEqual(
        memberTabs({ ...member, passoutYear }).map((item) => item.id),
        ["feed", "me"],
      );
    }
  });
});

describe("inSettings, which lights the avatar", () => {
  it("is true on the list and on every page of it, and on no look-alike address", () => {
    for (const pathname of ["/settings", "/settings/profile", "/settings/account"]) assert.equal(inSettings(pathname), true, pathname);
    for (const pathname of ["/archive", "/settingsx", "/me/settings", "/"]) assert.equal(inSettings(pathname), false, pathname);
  });
});

describe("tab bar boundary", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  it("is one list for the phone's bottom bar and the wide screen's header", () => {
    assert.match(read("components/bottom-tabs.tsx"), /useMemberTabs\(/);
    assert.match(read("components/app-header.tsx"), /useMemberTabs\(/);
    for (const file of ["components/bottom-tabs.tsx", "components/app-header.tsx"]) {
      assert.doesNotMatch(read(file), /href="\/(archive|me|settings|batch)/, file);
    }
  });

  it("is drawn by the member layout for members only, and leaves room for itself and the phone's bottom edge", () => {
    const layout = read("app/(member)/layout.tsx");
    assert.match(layout, /const memberId = open \? viewer\.userId : null;/);
    assert.match(layout, /<BottomTabs memberId=\{memberId\}/);
    assert.match(layout, /pb-tab-bar/);
    assert.match(read("app/utilities.css"), /@utility pb-tab-bar\s*\{[^}]*var\(--spacing-tabs\)[^}]*env\(safe-area-inset-bottom/);
  });
});
