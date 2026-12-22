import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { isPrivatePath } from "./private-paths.ts";
import { retiredLinkResponse } from "./retired-links.ts";

const root = join(import.meta.dirname, "..");
const token = "a".repeat(43);
const ask = (path: string, origin = "https://ajinkyans.com") => retiredLinkResponse(new URL(path, origin));

describe("an old link that was retired", () => {
  it("is sent to the one page that says so, with the token gone from the address", () => {
    for (const path of [`/g/${token}`, "/g", "/g/short", `/g/${token}/more`, "/glance", "/glance?notice=replaced"]) {
      const response = ask(path);
      assert.equal(response?.status, 307, path);
      assert.equal(response?.headers.get("location"), "https://ajinkyans.com/link-ended", path);
    }
  });

  it("is never kept, indexed or passed on as a referrer", () => {
    const headers = ask(`/g/${token}`)!.headers;
    assert.equal(headers.get("cache-control"), "private, no-store");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.equal(headers.get("x-robots-tag"), "noindex, noimageindex, noarchive");
  });

  it("removes the old family cookie from the browser, secure on https", () => {
    const cookie = ask("/glance")!.headers.get("set-cookie") ?? "";
    assert.match(cookie, /^aj_glance=;/);
    for (const part of ["Max-Age=0", "Path=/", "HttpOnly", "SameSite=Lax", "Secure"]) assert.ok(cookie.includes(part), part);
    assert.doesNotMatch(ask("/glance", "http://localhost:5173")!.headers.get("set-cookie") ?? "", /Secure/);
  });

  it("leaves every other address alone, the batch family link's included", () => {
    for (const path of ["/", "/s/token", "/shared", "/gallery", "/glances", "/link-ended", "/api/v1/shares"]) assert.equal(ask(path), null, path);
  });

  it("stays private, so no service worker or crawler keeps it", () => {
    for (const path of ["/g/x", "/glance"]) assert.equal(isPrivatePath(path), true, path);
  });
});

describe("the removed whole-archive link", () => {
  it("has no page, route, view-model or server code left", () => {
    for (const gone of [
      "app/g", "app/glance", "app/api/v1/glance", "components/glance-gallery.tsx", "view-models/use-glance.ts",
      "content/copy/glance.ts", "lib/glance-cards.ts", "lib/glance-closed.ts", "lib/glance-entry.ts",
      "lib/glance-image.ts", "lib/glance-rate.ts", "lib/glance-row.ts", "lib/glance-store.ts",
    ]) {
      assert.equal(existsSync(join(root, gone)), false, gone);
    }
  });

  it("is turned away by middleware before any session is read", () => {
    const source = readFileSync(join(root, "middleware.ts"), "utf8");
    assert.ok(source.indexOf("retiredLinkResponse(") > 0);
    assert.ok(source.indexOf("retiredLinkResponse(request.nextUrl)") < source.indexOf("createServerClient("));
  });
});
