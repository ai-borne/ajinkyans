import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withSecurityHeaders } from "./security-headers.ts";

const ask = async (address: string, response: Response) => withSecurityHeaders(async () => response)(new Request(address));
const html = (status = 200) => new Response("page", { status, headers: { "content-type": "text/html; charset=utf-8" } });
const REPORT_ONLY = "content-security-policy-report-only";
const codeIn = (policy: string | null) => /'nonce-([^']+)'/.exec(policy ?? "")?.[1];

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

describe("the full policy, watched and not yet enforced", () => {
  const watched = (request: Request, handler = async (_asked: Request) => html()) =>
    withSecurityHeaders(handler, { supabaseUrl: "https://project.supabase.test" })(request);

  it("goes out on a page beside today's enforced policy, with the database's address in it", async () => {
    const { headers } = await watched(new Request("https://ajinkyans.com/"));
    assert.match(headers.get(REPORT_ONLY) ?? "", /connect-src 'self' https:\/\/project\.supabase\.test(;|$)/);
    assert.equal(headers.get("content-security-policy"), "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  });

  it("gives the framework and the browser the same code, new for each request, and never the visitor's", async () => {
    const seen: string[] = [];
    for (let turn = 0; turn < 2; turn += 1) {
      const request = new Request("https://ajinkyans.com/", { headers: { "content-security-policy": "script-src 'nonce-theirs'" } });
      let asked: string | undefined;
      const response = await watched(request, async (inner) => {
        assert.equal(inner.headers.get("content-security-policy"), null);
        asked = codeIn(inner.headers.get(REPORT_ONLY));
        return html();
      });
      assert.ok(asked && asked !== "theirs");
      assert.equal(codeIn(response.headers.get(REPORT_ONLY)), asked);
      seen.push(asked);
    }
    assert.notEqual(seen[0], seen[1]);
  });

  it("is left off answers that are not pages, which run no script", async () => {
    const { headers } = await watched(new Request("https://ajinkyans.com/api/v1/shares"), async () => Response.json({}));
    assert.equal(headers.get(REPORT_ONLY), null);
  });
});

describe("what other sites and the page itself may use", () => {
  it("keeps other sites from showing our photographs, and turns off the camera, microphone and location", async () => {
    const { headers } = await ask("https://ajinkyans.com/api/v1/photos/1/image/thumb", new Response("picture", { headers: { "content-type": "image/jpeg" } }));
    assert.equal(headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal(headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
  });

  it("tells another site only our address, never the page, and leaves a stricter rule alone", async () => {
    assert.equal((await ask("https://ajinkyans.com/", html())).headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    const strict = new Response(null, { status: 307, headers: { "referrer-policy": "no-referrer" } });
    assert.equal((await ask("https://ajinkyans.com/s/made-up", strict)).headers.get("referrer-policy"), "no-referrer");
  });

  it("keeps the visitor counter off a family link's address, and on the other pages", async () => {
    assert.match((await ask("https://ajinkyans.com/s/made-up/more", html(404))).headers.get("cache-control") ?? "", /no-transform/);
    assert.doesNotMatch((await ask("https://ajinkyans.com/", html())).headers.get("cache-control") ?? "", /no-transform/);
  });
});
