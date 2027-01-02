import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { SIGN_OUT_PATH } from "@ajinkyans/core/sign-out";
import { reviewPath } from "./member-route.ts";
import * as nav from "./member-nav.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("the member header", () => {
  it("replaces the old Menu: no menu list is built, and the menu component is gone", () => {
    assert.equal("memberNav" in nav, false);
    assert.equal(existsSync(join(root, "components/site-menu.tsx")), false);
    for (const file of ["components/site-header.tsx", "components/app-header.tsx", "app/(member)/layout.tsx"]) {
      assert.doesNotMatch(read(file), /SiteMenu|site-menu|memberNav/, file);
    }
  });

  it("draws the brand, then the bell and the avatar, from its view-model and with no role checks of its own", () => {
    const header = read("components/app-header.tsx");
    assert.match(header, /<HeaderBar/);
    assert.match(header, /useAppHeader\(/);
    assert.ok(header.indexOf("bell.href") < header.indexOf("avatar.href"));
    assert.doesNotMatch(header, /=== "admin"|=== "alumnus"|isAdmin|\.role\b|email/);
    assert.doesNotMatch(header, /href="\/(upload|me|review|admin|directory|notifications|settings)"/);
    assert.doesNotMatch(header, /reviewPath|\/auth\/sign-out/);
  });

  it("keeps the sign-out button in its own file, as a POST form, used by the signed-out header and Settings", () => {
    const button = read("components/sign-out-button.tsx");
    assert.match(button, /action=\{SIGN_OUT_PATH\}/);
    assert.equal(SIGN_OUT_PATH, "/auth/sign-out");
    assert.match(button, /method="post"/);
    assert.match(read("components/site-header.tsx"), /<SignOutButton/);
    assert.match(read("components/settings-section.tsx"), /<SignOutButton/);
  });

  it("keeps review on its server gate, whatever the header or Settings show, and has no /admin page left", () => {
    assert.equal(reviewPath("admin"), null);
    for (const role of profileRoles.filter((value) => value !== "admin")) assert.equal(reviewPath(role), "/archive", role);
    assert.match(read("app/(member)/review/page.tsx"), /reviewPath\(/);
    assert.equal(existsSync(join(root, "app/(member)/admin")), false);
  });

  it("uses the body size for control text and one touch target on the header, the sheet, the Add button and the forms", () => {
    const files = [
      "components/site-header.tsx",
      "components/app-header.tsx",
      "components/sign-out-button.tsx",
      "components/upload-fab.tsx",
      "components/ui/sheet.tsx",
      "components/profile-form.tsx",
      "components/profile-edit-form.tsx",
      "components/settings-shell.tsx",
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
      const source = read(file);
      assert.doesNotMatch(source, /\btext-sm\b/, file);
      assert.doesNotMatch(source, /\bh-10\b/, file);
      assert.doesNotMatch(source, /\bh-9\b/, file);
    }
    const css = read("app/globals.css");
    assert.match(css, /@layer base\s*\{[\s\S]*a\s*\{[\s\S]*color:\s*inherit/);
    assert.doesNotMatch(css, /^a\s*\{/m);
    const button = read("components/ui/button.tsx");
    assert.match(button, /text-base/);
    assert.match(button, /\btouch-target\b/);
    assert.doesNotMatch(button, /size:\s*\{/);
    const input = read("components/ui/input.tsx");
    assert.match(input, /text-base/);
    assert.match(input, /\bmin-h-touch\b/);
    // The textarea takes its text size from the shared field class in input.tsx.
    assert.match(read("components/ui/textarea.tsx"), /fieldClass/);
  });
});
