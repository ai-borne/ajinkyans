import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { browserClient } from "./browser-client.ts";

describe("the page's own client", () => {
  // The server draws the member pages first, with no browser around them.
  it("can be made where there is no browser, and is made once", () => {
    assert.equal(typeof globalThis.window, "undefined");
    const made = browserClient("https://project.supabase.test", "anon");
    assert.equal(browserClient("https://project.supabase.test", "anon"), made);
  });
});
