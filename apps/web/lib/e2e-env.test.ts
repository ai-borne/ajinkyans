import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { memberProjects } from "../e2e/member-projects.ts";
import { E2E_ADDRESSES, E2E_HOSTS, FAKE_KEYS, TURNSTILE_TEST_KEYS, e2eMemberEnv, e2eServerEnv, secretNames, withoutSecrets } from "./e2e-env.ts";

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

describe("the environment the member tests give their server", () => {
  const names = secretNames(example);
  const loud = Object.fromEntries(names.map((name) => [name, `real-${name}`]));
  const env = e2eMemberEnv({ ...loud, PATH: "/usr/bin" }, names, E2E_ADDRESSES.backend);

  it("points the app at the fake backend, with keys that are made up", () => {
    assert.equal(env.SUPABASE_URL, E2E_ADDRESSES.backend);
    assert.equal(env.SUPABASE_ANON_KEY, FAKE_KEYS.anon);
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, FAKE_KEYS.service);
  });

  it("can sign photograph links, with a made-up secret, so the tests use the way members do", () => {
    assert.ok(env.PHOTO_LINK_SECRET);
  });

  it("lets no real secret through", () => {
    for (const [name, value] of Object.entries(env)) assert.doesNotMatch(value, /^real-/, `${name} leaked into the test server`);
  });

  it("leaves email off and storage without a key", () => {
    for (const name of ["RESEND_API_KEY", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "FOUNDER_EMAILS"]) assert.equal(env[name], "", name);
  });

  it("refuses to point the app at anything but this computer", () => {
    for (const address of ["https://abcdefgh.supabase.co", "http://0.0.0.0:4175", ""]) {
      assert.throws(() => e2eMemberEnv({}, names, address), /only this computer's own address/);
    }
  });

  it("gives the fake backend's own process no secret at all", () => {
    const own = withoutSecrets({ ...loud, PATH: "/usr/bin" }, names);
    for (const name of names) assert.equal(own[name], "", name);
    assert.equal(own.PATH, "/usr/bin");
  });
});

describe("the member screens' browsers", () => {
  it("are Chromium and WebKit, each at a phone, a large phone, a tablet both ways and a laptop", () => {
    const seen = memberProjects(E2E_ADDRESSES.member).map(({ use }) => `${use.defaultBrowserType} ${use.viewport?.width}`);
    const widths = [360, 390, 820, 1180, 1366];
    assert.deepEqual(seen.sort(), ["chromium", "webkit"].flatMap((name) => widths.map((width) => `${name} ${width}`)).sort());
  });
});

describe("the browser test setup", () => {
  it("serves the build, and the development server, with a config that never reads .dev.vars or any env file", () => {
    for (const path of ["vite.e2e.config.ts", "vite.e2e-dev.config.ts"]) {
      const config = readFileSync(join(root, path), "utf8");
      assert.match(config, /envDir:\s*false/, path);
      assert.match(config, /remoteBindings:\s*false/, path);
    }
  });

  it("holds no real secret and names no database", () => {
    for (const path of ["playwright.config.ts", "vite.e2e.config.ts", "vite.e2e-dev.config.ts", "lib/e2e-env.ts", "e2e/fake-backend.ts", "e2e/fake-auth.ts", "e2e/fake-rest.ts", "e2e/fake-data.ts", "e2e/start-fake-backend.ts"]) {
      const text = readFileSync(join(root, path), "utf8");
      assert.doesNotMatch(text, /process\.env\.(SUPABASE|R2_|RESEND|TURNSTILE_SECRET)/, path);
      assert.doesNotMatch(text, /supabase\.co|\.dev\.vars(?!\.example)/, path);
    }
  });
});
