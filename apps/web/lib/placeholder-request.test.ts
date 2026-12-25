import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { asksForWholePage, asksOnlyForPlaceholder } from "./placeholder-request.ts";
import { APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL } from "../node_modules/vinext/dist/server/app-rsc-render-mode.js";
import { VINEXT_RSC_RENDER_MODE_HEADER } from "../node_modules/vinext/dist/server/headers.js";

const members = join(import.meta.dirname, "../app/(member)");
const read = (path: string) => readFileSync(join(members, path), "utf8");

describe("asksOnlyForPlaceholder", () => {
  it("knows the framework's own marker, so a new version that renames it fails here and not silently", () => {
    assert.equal(asksOnlyForPlaceholder(new Headers({ [VINEXT_RSC_RENDER_MODE_HEADER]: APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL })), true);
  });

  it("is false for a visit, and for any other kind of early fetch", () => {
    assert.equal(asksOnlyForPlaceholder(new Headers()), false);
    assert.equal(asksOnlyForPlaceholder(new Headers({ [VINEXT_RSC_RENDER_MODE_HEADER]: "navigation" })), false);
    assert.equal(asksOnlyForPlaceholder(new Headers({ [VINEXT_RSC_RENDER_MODE_HEADER]: "prefetch-dynamic-shell" })), false);
  });
});

describe("asksForWholePage", () => {
  it("is true only when the browser itself says it is opening a page", () => {
    assert.equal(asksForWholePage(new Headers({ "sec-fetch-dest": "document" })), true);
  });

  it("is false for a tap inside the app, an outline fetched ahead, a frame, and a browser that does not say", () => {
    for (const sent of [{ "sec-fetch-dest": "empty" }, { "sec-fetch-dest": "iframe" }, {}] as Record<string, string>[]) {
      assert.equal(asksForWholePage(new Headers(sent)), false);
    }
  });
});

describe("pages whose gate stands aside for a placeholder", () => {
  const every = readdirSync(members, { recursive: true, encoding: "utf8" });
  const gated = every.filter(
    (path) => path.endsWith("layout.tsx") && read(path).match(/MemberGate|gateMember/),
  );

  it("each check the member for themselves, so a made-up marker opens nothing", () => {
    assert.ok(gated.length >= 7, `only ${gated.length} gated pages found`);
    for (const layout of gated) {
      // The page beside it, or, for a layout around several, every page under it.
      const beside = layout.replace("layout.tsx", "page.tsx");
      const pages = existsSync(join(members, beside)) ? [beside] : every.filter((path) => path.startsWith(dirname(layout)) && path.endsWith("page.tsx"));
      assert.ok(pages.length > 0, `${beside} is missing`);
      for (const page of pages) {
        assert.match(read(page), /await requireVouched\(\)|const next = enterPath\(viewer\);\s+if \(next !== [^;]+redirect\(/, `${page} has no check of its own`);
      }
    }
  });
});
