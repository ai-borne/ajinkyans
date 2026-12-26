// @vitest-environment node
import { describe, expect, it } from "vitest";
import { OLD_COPIES_PATH } from "@/lib/old-copies";
import * as route from "./route";

const ask = (from?: string) => new Request(`https://ajinkyans.test${OLD_COPIES_PATH}`, { method: "POST", headers: from ? { "sec-fetch-site": from } : {} });

describe("asking the browser to clear its own cache", () => {
  it("is an ordinary, empty answer and not a redirect, and clears nothing but the cache", async () => {
    const response = await route.POST(ask());
    expect(response.status).toBe(204);
    expect(response.headers.get("clear-site-data")).toBe('"cache"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("");
  });

  it("is at the address the app asks, and cannot be set off by a link or a picture", () => {
    expect(OLD_COPIES_PATH).toBe("/api/v1/device/old-copies");
    expect(Object.keys(route)).toEqual(["POST"]);
  });

  it("is refused to another site, which could make a phone spend its time on it over and over", async () => {
    for (const from of ["cross-site", "same-site", "none"]) {
      const response = await route.POST(ask(from));
      expect(response.status).toBe(403);
      expect(response.headers.get("clear-site-data")).toBeNull();
    }
    expect((await route.POST(ask("same-origin"))).status).toBe(204);
  });
});
