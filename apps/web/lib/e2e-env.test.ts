import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { E2E_HOSTS, TURNSTILE_TEST_KEYS, e2eServerEnv, secretNames } from "./e2e-env.ts";

const root = join(import.meta.dirname, "..");
const example = readFileSync(join(root, ".dev.vars.example"), "utf8");

describe("the names of the worker's secrets", () => {
  it("come from the example file that lists them, one per line", () => {
    const names = secretNames("# a comment\nA=\nB=value\n\nC_D=x\n  \nnot a name\n");
    assert.deepEqual(names, ["A", "B", "C_D"]);
  });

  it("include the database, storage, email and Turnstile secrets the real app has", () => {
    const names = secretNames(example);
    for (const name of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "R2_SECRET_ACCESS_KEY", "RESEND_API_KEY", "TURNSTILE_SECRET"]) {
      assert.ok(names.includes(name), name);
    }
  });
});

describe("the environment the browser tests give the local server", () => {
  const names = secretNames(example);
  const loud = Object.fromEntries(names.map((name) => [name, `real-${name}`]));
  const env = e2eServerEnv({ ...loud, PATH: "/usr/bin", HOME: "/home/me" }, names);

  it("uses Cloudflare's published Turnstile test keys, which pass for anyone and protect nothing", () => {
    assert.equal(env.TURNSTILE_SITE_KEY, TURNSTILE_TEST_KEYS.siteKey);
    assert.equal(env.TURNSTILE_SECRET, TURNSTILE_TEST_KEYS.secret);
    assert.match(TURNSTILE_TEST_KEYS.siteKey, /^1x0{20}AA$/);
    assert.match(TURNSTILE_TEST_KEYS.secret, /^1x0{31}AA$/);
    assert.equal(env.TURNSTILE_HOSTNAMES, E2E_HOSTS);
  });

  it("empties every other secret, even when the person's own shell has it set", () => {
    for (const name of names) {
      if (["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET", "TURNSTILE_HOSTNAMES"].includes(name)) continue;
      assert.equal(env[name], "", `${name} leaked into the test server`);
    }
  });

  it("leaves the app unconfigured, so it can reach no database and no storage", () => {
    assert.equal(env.SUPABASE_URL, "");
    assert.equal(env.SUPABASE_ANON_KEY, "");
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, "");
  });

  it("keeps the ordinary variables the server needs to start, and drops nothing else of the shell's", () => {
    assert.equal(env.PATH, "/usr/bin");
    assert.equal(env.HOME, "/home/me");
  });

  it("is the same when no secret was set in the shell", () => {
    assert.deepEqual(e2eServerEnv({ PATH: "/usr/bin", HOME: "/home/me" }, names), env);
  });
});

describe("the browser test setup", () => {
  it("serves the build with a config that never reads .dev.vars or any env file", () => {
    const config = readFileSync(join(root, "vite.e2e.config.ts"), "utf8");
    assert.match(config, /envDir:\s*false/);
    assert.match(config, /remoteBindings:\s*false/);
  });

  it("holds no real secret and names no database", () => {
    for (const path of ["playwright.config.ts", "vite.e2e.config.ts", "lib/e2e-env.ts"]) {
      const text = readFileSync(join(root, path), "utf8");
      assert.doesNotMatch(text, /process\.env\.(SUPABASE|R2_|RESEND|TURNSTILE_SECRET)/, path);
      assert.doesNotMatch(text, /supabase\.co|\.dev\.vars(?!\.example)/, path);
    }
  });
});
