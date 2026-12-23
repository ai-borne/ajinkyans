import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { ENFORCED_POLICY, askWithPolicy, contentPolicy, newScriptCode } from "./content-policy.ts";
import { themeInitScript } from "./theme-script.ts";

const SUPABASE = "https://project.supabase.test";
const TURNSTILE = "https://challenges.cloudflare.com";
const COUNTER = "https://static.cloudflareinsights.com";

function rules(policy: string): Record<string, string[]> {
  const entries = policy.split("; ").map((rule) => rule.split(" ")).map(([name, ...sources]) => [name!, sources] as const);
  assert.equal(new Set(entries.map(([name]) => name)).size, entries.length, "a browser ignores the second of two rules with one name");
  return Object.fromEntries(entries);
}
const full = rules(contentPolicy({ code: "abc123", supabaseUrl: SUPABASE }));

describe("the full policy", () => {
  it("runs scripts from this site, the bot check and the visitor counter, and inline ones only by code or fingerprint", () => {
    const fingerprint = createHash("sha256").update(themeInitScript).digest("base64");
    assert.deepEqual(full["script-src"], ["'self'", "'nonce-abc123'", `'sha256-${fingerprint}'`, TURNSTILE, COUNTER]);
  });

  it("never allows any inline script, eval, or every address of a kind", () => {
    const scripts = full["script-src"]!.join(" ");
    assert.doesNotMatch(scripts, /unsafe|\*|(^| )(https?|data|blob):( |$)/);
    for (const [name, sources] of Object.entries(full)) assert.ok(!sources.some((source) => /\*|^https?:$/.test(source)), name);
  });

  it("connects to this site and the project's own database address, and nowhere else", () => {
    assert.deepEqual(full["connect-src"], ["'self'", SUPABASE]);
    const withPath = rules(contentPolicy({ code: "abc123", supabaseUrl: `${SUPABASE}/rest/v1/?key=1; script-src *` }));
    assert.deepEqual(withPath["connect-src"], ["'self'", SUPABASE], "only the origin is used");
    for (const supabaseUrl of [undefined, "", "not an address", "data:text/html,x"]) {
      assert.deepEqual(rules(contentPolicy({ code: "abc123", supabaseUrl }))["connect-src"], ["'self'"], String(supabaseUrl));
    }
  });

  it("frames only the bot check", () => {
    assert.deepEqual(full["frame-src"], [TURNSTILE]);
  });

  it("allows inline styles, which the viewer, the progress bar and the toasts need, and the previews of chosen photographs", () => {
    assert.deepEqual(full["style-src"], ["'self'", "'unsafe-inline'"]);
    assert.deepEqual(full["img-src"], ["'self'", "blob:"]);
  });

  it("falls back to this site alone, and sends forms only here", () => {
    assert.deepEqual(full["default-src"], ["'self'"]);
    assert.deepEqual(full["form-action"], ["'self'"]);
  });

  it("holds every rule that is already enforced", () => {
    for (const [name, sources] of Object.entries(rules(ENFORCED_POLICY))) assert.deepEqual(full[name], sources, name);
  });
});

describe("the one-time code", () => {
  it("is new every time and too long to guess", () => {
    const codes = Array.from({ length: 200 }, newScriptCode);
    assert.equal(new Set(codes).size, codes.length);
    for (const code of codes) {
      assert.match(code, /^[A-Za-z0-9+/]+={0,2}$/, "only letters a policy may hold");
      assert.ok(Buffer.from(code, "base64").length >= 16, "at least 128 bits");
    }
  });
});

describe("the request the framework sees", () => {
  const policy = contentPolicy({ code: "ours", supabaseUrl: SUPABASE });

  it("carries our policy, and nothing the visitor sent under either name", async () => {
    const visitor = new Request("https://ajinkyans.com/login", {
      method: "POST",
      body: "kept",
      headers: {
        cookie: "a=1",
        "content-security-policy": "script-src 'nonce-theirs'",
        "Content-Security-Policy-Report-Only": "script-src 'nonce-theirs-too'",
      },
    });
    const asked = askWithPolicy(visitor, policy);
    assert.doesNotMatch(JSON.stringify([...asked.headers]), /theirs/);
    assert.equal(asked.headers.get("content-security-policy-report-only"), policy);
    assert.equal(asked.headers.get("content-security-policy"), null);
    assert.equal(asked.headers.get("cookie"), "a=1");
    assert.equal(asked.method, "POST");
    assert.equal(asked.url, visitor.url);
    assert.equal(await asked.text(), "kept");
  });
});
