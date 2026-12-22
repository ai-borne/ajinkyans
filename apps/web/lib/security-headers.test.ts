import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withSecurityHeaders } from "./security-headers.ts";

const ask = async (address: string, response: Response) => withSecurityHeaders(async () => response)(new Request(address));

describe("the headers every answer carries", () => {
  it("refuse framing by another site, a guessed file type, a changed base address and plugins", async () => {
    const { headers } = await ask("https://ajinkyans.com/", new Response("page"));
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("content-security-policy"), "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  });

  it("keep the browser on https, but only when the page came over https", async () => {
    const live = await ask("https://ajinkyans.com/", new Response("page"));
    assert.match(live.headers.get("strict-transport-security") ?? "", /^max-age=\d{8,}$/);
    const local = await ask("http://localhost:5173/", new Response("page"));
    assert.equal(local.headers.get("strict-transport-security"), null);
  });

  it("never replace a header the route set itself, nor its status, body or cookies", async () => {
    const own = new Response("made", { status: 201, headers: { "content-security-policy": "default-src 'none'", "x-robots-tag": "noindex" } });
    own.headers.append("set-cookie", "a=1");
    own.headers.append("set-cookie", "b=2");
    const response = await ask("https://ajinkyans.com/", own);
    assert.equal(response.status, 201);
    assert.equal(await response.text(), "made");
    assert.equal(response.headers.get("content-security-policy"), "default-src 'none'");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.deepEqual(response.headers.getSetCookie(), ["a=1", "b=2"]);
  });

  it("can be added to a redirect, whose own headers cannot be changed", async () => {
    const response = await ask("https://ajinkyans.com/", Response.redirect("https://ajinkyans.com/login", 307));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "https://ajinkyans.com/login");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
  });
});
