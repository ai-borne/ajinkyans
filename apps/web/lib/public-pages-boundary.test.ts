import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { clientCode } from "./import-graph.ts";

const root = join(import.meta.dirname, "..");
const app = (path: string) => join(root, "app", path);
const read = (path: string) => readFileSync(join(root, path), "utf8");

// What only a signed-in member needs. None of it may be sent to someone who has just opened the landing page.
const MEMBER_ONLY_PACKAGES = ["@supabase/ssr", "@supabase/supabase-js", "@tanstack/react-query", "sonner"];
const MEMBER_ONLY_FILES = ["components/providers.tsx", "components/providers-context.ts"];

const publicEntries = [
  app("layout.tsx"),
  app("(public)/layout.tsx"),
  app("(home)/layout.tsx"),
  app("(home)/page.tsx"),
  app("(public)/login/page.tsx"),
  app("(public)/rules/page.tsx"),
  app("(public)/privacy/page.tsx"),
  app("not-found.tsx"),
];

describe("public pages: the landing page, the sign-in page, the rules and privacy pages and the not-found page", () => {
  it("have every entry point where the plan puts it", () => {
    for (const entry of publicEntries) assert.ok(existsSync(entry), `${entry} is missing`);
  });

  const code = clientCode(publicEntries, root);

  it("send no member-only package to the browser, and say which file did if one slips in", () => {
    for (const name of MEMBER_ONLY_PACKAGES) {
      assert.equal(code.packages.has(name), false, `${name} reaches a public page through ${code.importers.get(name)?.join(", ")}`);
    }
  });

  it("send no member-only provider to the browser", () => {
    for (const file of MEMBER_ONLY_FILES) assert.equal(code.files.has(file), false, `${file} reaches a public page`);
  });

  it("send only the words their own buttons need, not every screen's", () => {
    const through = [...code.files].filter((file) => /from "@\/content\/copy"/.test(read(file)));
    assert.deepEqual(through, []);
    assert.equal(code.files.has("content/copy/index.ts"), false);
  });

  it("still send the sign-in form, the Turnstile check and the service worker registration", () => {
    for (const file of ["components/login-form.tsx", "components/turnstile-field.tsx", "components/service-worker.tsx"]) {
      assert.ok(code.files.has(file), `${file} should be on the public pages`);
    }
  });

  it("keep the rules and privacy pages static: no signed-in member's lookup, no session, no client code of their own", () => {
    for (const page of ["rules", "privacy"]) {
      const source = read(`app/(public)/${page}/page.tsx`);
      for (const name of ["getViewer", "requireVouched", "createSupabaseServer", "cookies(", "headers(", '"use client"']) {
        assert.equal(source.includes(name), false, `app/(public)/${page}/page.tsx has ${name}`);
      }
      const own = clientCode([app(`(public)/${page}/page.tsx`)], root);
      for (const name of MEMBER_ONLY_PACKAGES) assert.equal(own.packages.has(name), false, `${name} reaches /${page}`);
    }
  });

  it("keep the root layout free of providers, the signed-in member's lookup and the member header", () => {
    const layout = read("app/layout.tsx");
    for (const name of ["AppProviders", "getViewer", "SiteHeader", "AppHeader", "BottomTabs", "headers("]) {
      assert.equal(layout.includes(name), false, `app/layout.tsx still has ${name}`);
    }
  });
});

describe("member pages", () => {
  it("get the providers, the header and the tab bar from their own layout, so the walker can see them", () => {
    const layout = read("app/(member)/layout.tsx");
    assert.match(layout, /<AppProviders/);
    assert.match(layout, /<SiteHeader/);
    assert.match(layout, /<AppHeader/);
    assert.match(layout, /<BottomTabs memberId=\{memberId\}/);
    assert.match(layout, /pb-tab-bar/);
    const code = clientCode([app("(member)/layout.tsx")], root);
    for (const name of ["@supabase/ssr", "@tanstack/react-query", "sonner"]) assert.ok(code.packages.has(name), `${name} should load for members`);
    assert.ok(code.files.has("components/providers.tsx"));
  });

  it("live in the member group, so every signed-in page is under that layout", () => {
    for (const page of ["archive", "batch/[year]", "directory", "enter", "me", "notifications", "onboarding", "photo/[id]", "review", "settings/(list)", "settings/[section]", "upload", "waiting"]) {
      assert.ok(existsSync(app(`(member)/${page}/page.tsx`)), `app/(member)/${page}/page.tsx is missing`);
    }
  });

  it("keep the family link page on providers alone, with no member header", () => {
    const layout = read("app/shared/layout.tsx");
    assert.match(layout, /<AppProviders/);
    assert.doesNotMatch(layout, /SiteHeader|AppHeader|getViewer/);
  });
});

describe("signing in without loading the member code", () => {
  it("loads the Supabase browser client only when someone presses the button, from one shared module", () => {
    const login = read("view-models/use-login.ts");
    assert.match(login, /import\("@\/lib\/browser-client"\)/);
    assert.doesNotMatch(login, /^import .*(sonner|providers|@supabase)/m);
    assert.match(read("components/providers.tsx"), /from "@\/lib\/browser-client"/);
  });
});
