import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { adminPath, reviewPath } from "./member-route.ts";
import { memberNav, memberTabs, type MemberNav, type MemberNavLink, type MemberTab } from "./member-nav.ts";

const alumnus = { role: "alumnus", vouchingEnabled: false, unread: 0, pathname: "/archive", captainReview: false };

function link(id: MemberNavLink["id"], label: string, href: string, current = false): MemberNavLink {
  return { kind: "link", id, label, href, current };
}

function signOut() {
  return { kind: "sign-out" as const, id: "sign-out" as const, label: copy.signOut };
}

describe("member nav", () => {
  it("gives an alumnus Add, Profile, and Sign out when vouching is off and nothing is unread", () => {
    assert.deepEqual(memberNav(alumnus), {
      add: link("add", copy.nav.add, "/upload"),
      menu: [link("profile", copy.nav.profile, "/me"), signOut()],
    } satisfies MemberNav);
    assert.equal(copy.nav.add, "Add");
    assert.equal(copy.nav.profile, "Profile");
  });

  it("adds Notices with the count when something is unread", () => {
    const nav = memberNav({ ...alumnus, unread: 2, pathname: "/notifications" });
    assert.deepEqual(nav.menu, [
      link("notices", copy.nav.noticesCount(2), "/notifications", true),
      link("profile", copy.nav.profile, "/me"),
      signOut(),
    ]);
    assert.equal(nav.menu[0]?.kind === "link" ? nav.menu[0].label : "", "Notices (2)");
    assert.equal(
      nav.menu.some((item) => item.id === "notices" && item.kind === "link" && item.current),
      true,
    );
  });

  it("adds Directory when vouching is on", () => {
    const nav = memberNav({ ...alumnus, vouchingEnabled: true, pathname: "/directory" });
    assert.deepEqual(nav.menu, [
      link("directory", copy.nav.directory, "/directory", true),
      link("profile", copy.nav.profile, "/me"),
      signOut(),
    ]);
  });

  it("gives a captain Review and withholds Captains, when captain review is on", () => {
    const nav = memberNav({ ...alumnus, role: "captain", pathname: "/review", captainReview: true });
    assert.equal(nav.add.label, copy.nav.add);
    assert.deepEqual(
      nav.menu.map((item) => item.id),
      ["profile", "review", "sign-out"],
    );
    const review = nav.menu.find((item) => item.id === "review");
    assert.equal(review?.kind, "link");
    if (review?.kind === "link") {
      assert.equal(review.label, copy.nav.review);
      assert.equal(review.href, "/review");
      assert.equal(review.current, true);
    }
  });

  it("gives an admin Review and Captains", () => {
    const nav = memberNav({ ...alumnus, role: "admin", vouchingEnabled: true, unread: 2, pathname: "/admin" });
    assert.equal(nav.add.label, copy.nav.add);
    assert.deepEqual(
      nav.menu.map((item) => item.id),
      ["directory", "notices", "profile", "review", "captains", "sign-out"],
    );
    const captains = nav.menu.find((item) => item.id === "captains");
    assert.equal(captains?.kind, "link");
    if (captains?.kind === "link") {
      assert.equal(captains.label, copy.nav.captains);
      assert.equal(captains.href, "/admin");
      assert.equal(captains.current, true);
    }
  });

  it("marks the current path and leaves the others unmarked", () => {
    const onUpload = memberNav({ ...alumnus, pathname: "/upload" });
    assert.equal(onUpload.add.current, true);
    assert.equal(
      onUpload.menu.every((item) => item.kind === "sign-out" || item.current === false),
      true,
    );
    const onProfile = memberNav({ ...alumnus, pathname: "/me" });
    assert.equal(onProfile.add.current, false);
    const profile = onProfile.menu.find((item) => item.id === "profile");
    assert.equal(profile?.kind, "link");
    if (profile?.kind === "link") assert.equal(profile.current, true);
  });

  it("gives an unknown role the alumnus set", () => {
    assert.deepEqual(memberNav({ ...alumnus, role: "founder" }), memberNav(alumnus));
    assert.deepEqual(memberNav({ ...alumnus, role: "" }), memberNav(alumnus));
  });
});

describe("header boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("renders memberNav and does not build its own link list", () => {
    const header = readFileSync(join(root, "components/site-header.tsx"), "utf8");
    const menuPath = join(root, "components/site-menu.tsx");
    assert.equal(existsSync(menuPath), true);
    const menu = readFileSync(menuPath, "utf8");
    assert.match(header, /memberNav\(/);
    assert.match(header, /nav\.add\.href/);
    assert.match(header, /nav\.add\.label/);
    assert.match(header, /aria-current=\{nav\.add\.current \? "page" : undefined\}/);
    assert.ok(header.indexOf("{copy.brand}") < header.indexOf("nav.add.href"));
    assert.ok(header.indexOf("nav.add.href") < header.indexOf("<SiteMenu"));
    assert.doesNotMatch(header, /=== "admin"|=== "captain"|=== "alumnus"/);
    assert.doesNotMatch(header, /profile\.role|profile\.username|copy\.nav\.archive/);
    assert.doesNotMatch(header, /href="\/(upload|me|review|admin|directory|notifications)"/);
    assert.doesNotMatch(header, /\/auth\/sign-out/);
    assert.doesNotMatch(header, /reviewPath|adminPath/);
    assert.doesNotMatch(header, /text-sm/);
    assert.match(menu, /item\.kind === "sign-out"/);
    assert.match(menu, /action="\/auth\/sign-out"/);
    assert.match(menu, /method="post"/);
    assert.match(menu, /aria-current=\{item\.current \? "page" : undefined\}/);
    assert.match(menu, /copy\.nav\.menu/);
    assert.match(menu, /min-h-11/);
    assert.match(menu, /text-base/);
    assert.doesNotMatch(menu, /text-sm|reviewPath|adminPath|=== "admin"|=== "captain"/);
    assert.equal(copy.nav.menu, "Menu");
  });

  it("takes Review away from a captain while captain review is off, and always keeps it for an admin", () => {
    const captain = memberNav({ ...alumnus, role: "captain", captainReview: false });
    assert.deepEqual(captain.menu.map((item) => item.id), ["profile", "sign-out"]);
    for (const captainReview of [false, true]) {
      const admin = memberNav({ ...alumnus, role: "admin", captainReview });
      assert.equal(admin.menu.some((item) => item.id === "review"), true, String(captainReview));
      const member = memberNav({ ...alumnus, role: "alumnus", captainReview });
      assert.equal(member.menu.some((item) => item.id === "review"), false, String(captainReview));
    }
  });

  it("keeps review and admin on the server gates", () => {
    assert.equal(reviewPath("alumnus", true), "/archive");
    assert.equal(reviewPath("captain", true), null);
    assert.equal(reviewPath("admin", true), null);
    assert.equal(adminPath("alumnus"), "/archive");
    assert.equal(adminPath("captain"), "/archive");
    assert.equal(adminPath("admin"), null);
    const review = readFileSync(join(root, "app/(member)/review/page.tsx"), "utf8");
    const admin = readFileSync(join(root, "app/(member)/admin/page.tsx"), "utf8");
    assert.match(review, /reviewPath\(/);
    assert.match(admin, /adminPath\(/);
  });

  it("uses 16px control text and a 44px button on the header and the forms already split", () => {
    const files = [
      "components/site-header.tsx",
      "components/site-menu.tsx",
      "components/profile-form.tsx",
      "components/upload-form.tsx",
      "components/upload-details.tsx",
      "components/upload-picker.tsx",
      "components/archive-filters.tsx",
      "components/login-form.tsx",
      "components/ui/button.tsx",
      "components/ui/input.tsx",
      "components/ui/textarea.tsx",
    ];
    for (const file of files) {
      const source = readFileSync(join(root, file), "utf8");
      assert.doesNotMatch(source, /text-sm/, file);
      assert.doesNotMatch(source, /\bh-10\b/, file);
      assert.doesNotMatch(source, /\bh-9\b/, file);
    }
    const css = readFileSync(join(root, "app/globals.css"), "utf8");
    assert.match(css, /@layer base\s*\{[\s\S]*a\s*\{[\s\S]*color:\s*inherit/);
    assert.doesNotMatch(css, /^a\s*\{/m);
    const button = readFileSync(join(root, "components/ui/button.tsx"), "utf8");
    assert.match(button, /text-base/);
    assert.match(button, /min-h-11/);
    assert.doesNotMatch(button, /size:\s*\{/);
    const input = readFileSync(join(root, "components/ui/input.tsx"), "utf8");
    assert.match(input, /text-base/);
    assert.match(input, /min-h-11/);
    const textarea = readFileSync(join(root, "components/ui/textarea.tsx"), "utf8");
    // The textarea takes its text size from the shared field class in input.tsx.
    assert.match(textarea, /fieldClass/);
  });
});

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
