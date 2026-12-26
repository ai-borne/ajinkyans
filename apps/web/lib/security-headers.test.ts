import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKERS_FOLDER } from "./built-files.ts";
import type { PolicyMode } from "./content-policy.ts";
import { withSecurityHeaders } from "./security-headers.ts";

const ask = async (address: string, response: Response) => withSecurityHeaders(async () => response)(new Request(address));
const html = (status = 200) => new Response("page", { status, headers: { "content-type": "text/html; charset=utf-8" } });
const HEADER: Record<PolicyMode, string> = { enforced: "content-security-policy", watching: "content-security-policy-report-only" };
const MODES = Object.keys(HEADER) as PolicyMode[];
const otherThan = (mode: PolicyMode) => MODES.find((each) => each !== mode)!;
const codeIn = (policy: string | null) => /'nonce-([^']+)'/.exec(policy ?? "")?.[1];

describe("the headers every answer carries", () => {
  it("refuse framing by another site and a guessed file type", async () => {
    const { headers } = await ask("https://ajinkyans.com/", new Response("page"));
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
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

for (const mode of MODES) {
  describe(`the content policy when it is ${mode}`, () => {
    const served = (request: Request, handler = async (_asked: Request) => html()) =>
      withSecurityHeaders(handler, { supabaseUrl: "https://project.supabase.test", mode })(request);

    it("goes out on a page under that one header, with the database's address in it, and no second policy beside it", async () => {
      const { headers } = await served(new Request("https://ajinkyans.com/"));
      assert.match(headers.get(HEADER[mode]) ?? "", /connect-src 'self' https:\/\/project\.supabase\.test(;|$)/);
      assert.equal(headers.get(HEADER[otherThan(mode)]), null);
    });

    it("gives the framework and the browser the same code, new for each request, and never the visitor's", async () => {
      const seen: string[] = [];
      for (let turn = 0; turn < 2; turn += 1) {
        const theirs = Object.fromEntries(MODES.map((each) => [HEADER[each], "script-src 'nonce-theirs'"]));
        let asked: string | undefined;
        const response = await served(new Request("https://ajinkyans.com/", { headers: theirs }), async (inner) => {
          assert.doesNotMatch(JSON.stringify([...inner.headers]), /theirs/);
          asked = codeIn(inner.headers.get("content-security-policy"));
          return html();
        });
        assert.ok(asked);
        assert.equal(codeIn(response.headers.get(HEADER[mode])), asked);
        seen.push(asked);
      }
      assert.notEqual(seen[0], seen[1]);
    });

    it("is left off answers that are not pages, which run no script", async () => {
      const { headers } = await served(new Request("https://ajinkyans.com/api/v1/shares"), async () => Response.json({}));
      for (const each of MODES) assert.equal(headers.get(HEADER[each]), null);
    });
  });
}

describe("the policy of the worker that opens a HEIC", () => {
  const script = () => new Response("run()", { headers: { "content-type": "text/javascript" } });
  const policyOf = async (path: string, response = script()) => (await ask(`https://ajinkyans.com${path}`, response)).headers.get("content-security-policy");

  it("lets it run the decoder, and nothing else: no network, no other site, no words turned into code", async () => {
    assert.equal(await policyOf(`/${WORKERS_FOLDER}/v2-abc.js`), "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'");
  });

  it("goes to that folder alone: no page and no other script may run WebAssembly", async () => {
    for (const path of ["/_next/static/chunks/v2-abc.js", `/${WORKERS_FOLDER}-other/a.js`, `/feed?from=/${WORKERS_FOLDER}/a.js`]) assert.equal(await policyOf(path), null, path);
    assert.doesNotMatch((await policyOf("/feed", html())) ?? "", /wasm/);
    assert.doesNotMatch((await policyOf(`/${WORKERS_FOLDER}/missing.js`, html(404))) ?? "", /wasm/);
  });
});

describe("the development server's allowance", () => {
  const scripts = async (options: { devServer?: boolean }) =>
    (await withSecurityHeaders(async () => html(), { ...options, mode: "enforced" })(new Request("http://localhost:5173/"))).headers.get("content-security-policy");

  it("is given only when the development server is the one asking", async () => {
    assert.match((await scripts({ devServer: true })) ?? "", /'unsafe-eval'/);
    for (const options of [{}, { devServer: false }]) assert.doesNotMatch((await scripts(options)) ?? "", /unsafe-eval/);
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
