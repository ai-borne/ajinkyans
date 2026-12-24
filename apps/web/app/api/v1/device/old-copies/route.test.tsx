// @vitest-environment node
import { describe, expect, it } from "vitest";
import { OLD_COPIES_PATH } from "@/lib/old-copies";
import * as route from "./route";

describe("asking the browser to clear its own cache", () => {
  it("is an ordinary, empty answer and not a redirect, and clears nothing but the cache", async () => {
    const response = await route.POST();
    expect(response.status).toBe(204);
    expect(response.headers.get("clear-site-data")).toBe('"cache"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("");
  });

  it("is at the address the app asks, and cannot be set off by a link or a picture", () => {
    expect(OLD_COPIES_PATH).toBe("/api/v1/device/old-copies");
    expect(Object.keys(route)).toEqual(["POST"]);
  });
});
