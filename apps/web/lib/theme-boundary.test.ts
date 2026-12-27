import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseTokens } from "./css-tokens.ts";
import { appSourceFiles } from "./source-files.ts";

// Where the theme lives, and the few places it is allowed to touch the page. Read as text: the app's server code
// cannot be rendered here, and these rules are about what the files say.

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const css = read("app/globals.css");
const layout = read("app/layout.tsx");
const relative = (path: string) => path.slice(root.length + 1);

describe("the stylesheet", () => {
  it("tells the browser the page has a light and a dark side, so form controls, scrollbars and the canvas follow", () => {
    assert.match(css, /:root\s*\{[^}]*color-scheme:\s*light dark/);
    assert.match(css, /:root\[data-theme="light"\]\s*\{[^}]*color-scheme:\s*light/);
    assert.match(css, /:root\[data-theme="dark"\]\s*\{[^}]*color-scheme:\s*dark/);
  });

  it("uses the attribute name that lib/theme.ts sets", async () => {
    const { THEME_ATTRIBUTE } = await import("./theme.ts");
    assert.equal(THEME_ATTRIBUTE, "data-theme");
  });

  it("keeps one set of roles: no second copy of the roles inside a media query or a theme selector", () => {
    assert.doesNotMatch(css, /@media\s*\(prefers-color-scheme/);
    const tokens = parseTokens(css);
    const duplicated = Object.keys(tokens).filter((name) => css.split(`${name}:`).length > 2);
    // Only these sizes step up with the screen's width. No colour is ever written twice.
    assert.deepEqual(duplicated.sort(), ["--fab-inset", "--screen-foot", "--spacing-gutter", "--text-front", "--text-section", "--text-title"]);
  });
});

describe("the root layout", () => {
  it("runs the theme script first thing in <head>, before any stylesheet or content", () => {
    assert.match(layout, /import \{ themeInitScript \} from "@\/lib\/theme-script"/);
    assert.match(layout, /<head>\s*<script dangerouslySetInnerHTML=\{\{ __html: themeInitScript \}\} \/>\s*<\/head>/);
  });

  it("lets the script change the <html> element before React takes over, without a hydration warning", () => {
    assert.match(layout, /<html lang="en"[^>]* suppressHydrationWarning>/);
  });
});

describe("raw HTML in the app", () => {
  it("is set in exactly one place: the theme script in the root layout, from a constant", () => {
    const users = appSourceFiles(root).filter((path) => read(relative(path)).includes("dangerouslySetInnerHTML"));
    assert.deepEqual(users.map(relative), ["app/layout.tsx"]);
    assert.equal(layout.split("dangerouslySetInnerHTML").length - 1, 1);
  });

  it("is not built from a variable, a prop, a cookie or a request", () => {
    assert.match(layout, /__html: themeInitScript\b/);
    assert.doesNotMatch(read("lib/theme-script.ts"), /process\.env|headers\(|cookies\(|searchParams|params\b/);
  });
});

describe("Settings", () => {
  it("shows the Light, Dark and System choice", () => {
    assert.match(read("components/settings-section.tsx"), /<ThemePicker \/>/);
  });

  it("is the only place that shows it", () => {
    const users = appSourceFiles(root).filter((path) => read(relative(path)).includes("<ThemePicker"));
    assert.deepEqual(users.map(relative), ["components/settings-section.tsx"]);
  });
});

describe("toasts", () => {
  it("take their colours from the roles, so they follow the theme instead of staying light", () => {
    const providers = read("components/providers.tsx");
    for (const variable of ["--normal-bg", "--normal-text", "--normal-border"]) assert.match(providers, new RegExp(`"${variable}": "var\\(--color-`));
  });
});
