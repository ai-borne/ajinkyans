import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { MEMBER_SPECS, memberProjects } from "../e2e/member-projects.ts";
import {
  E2E_ADDRESSES, E2E_FOLDERS, E2E_HOSTS, E2E_PART, FAKE_KEYS, MAX_PARTS, NO_WAY_OUT, TURNSTILE_TEST_KEYS, e2eAddresses, e2eFolders, e2eMemberEnv, e2ePart, e2eServerEnv, e2eStorage, secretNames,
  withoutSecrets,
} from "./e2e-env.ts";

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

// Playwright's routes alone do not hold: Safari's engine fetches past them once a page has a service worker.
describe("the way out of this computer, for every browser the tests start", () => {
  it("is a proxy where nobody answers, and only the test's own servers are reached without it", () => {
    const { hostname, port } = new URL(NO_WAY_OUT.server);
    assert.equal(hostname, "127.0.0.1");
    assert.equal(port, "9", "the discard port, where no server listens");
    assert.equal(NO_WAY_OUT.bypass, E2E_HOSTS);
    for (const address of Object.values(E2E_ADDRESSES)) assert.ok(E2E_HOSTS.split(",").includes(new URL(address).hostname), address);
  });

  it("is given to all of them at once", () => {
    const config = readFileSync(join(root, "playwright.config.ts"), "utf8");
    assert.match(config, /\n {2}use: \{[^\n]*proxy: NO_WAY_OUT/);
    assert.equal(config.match(/proxy:/g)?.length, 1);
    assert.ok(memberProjects(E2E_ADDRESSES.member).every(({ use }) => !("proxy" in use)));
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

  it("has Apple's button on, as a switch of its own, with no secret of Apple's", () => {
    assert.equal(env.APPLE_SIGN_IN, "on");
    assert.equal(env.APPLE_CLIENT_SECRET, "");
    assert.match(e2eMemberEnv(loud, names, E2E_ADDRESSES.backend).APPLE_CLIENT_SECRET!, /^made-up/);
  });

  it("empties every other secret, even when the person's own shell has it set", () => {
    for (const name of names) {
      if (["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET", "TURNSTILE_HOSTNAMES", "APPLE_SIGN_IN"].includes(name)) continue;
      assert.equal(env[name], "", `${name} leaked into the test server`);
    }
  });

  // The home page's facts are kept in Cloudflare's cache, which is in that storage, so one server would show the other's.
  it("keeps the server with no database out of the storage of the one that has the fake", () => {
    assert.equal(e2eStorage(env), E2E_FOLDERS.signedOutStorage);
    assert.equal(e2eStorage(e2eMemberEnv(loud, names, E2E_ADDRESSES.backend)), E2E_FOLDERS.storage);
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

  it("keeps no trace of each request, whose constant writing to disk held up the tests that wait for the disk", () => {
    assert.equal(env.X_LOCAL_OBSERVABILITY, "false");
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

// scripts/run-browser-tests.ts runs the browser tests in parts, side by side. One part's sign-ins, counts and stored pictures
// must never be another's.
describe("the parts of a run split on one computer", () => {
  const parts = Array.from({ length: MAX_PARTS }, (_, index) => index + 1);
  const portsOf = (part: number) => Object.values(e2eAddresses(part)).map((address) => Number(new URL(address).port));

  it("share no port and no folder", () => {
    const ports = parts.flatMap(portsOf);
    const folders = parts.flatMap((part) => Object.values(e2eFolders(part)));
    assert.equal(new Set(ports).size, ports.length);
    assert.equal(new Set(folders).size, folders.length);
  });

  it("use no port that browsers refuse to open", () => {
    // From https://fetch.spec.whatwg.org/#port-blocking, those above 4000.
    const refused = [4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080];
    for (const port of parts.flatMap(portsOf)) assert.ok(!refused.includes(port), String(port));
  });

  it("are the first part when none is named, as on CI's machines, and never one that does not exist", () => {
    assert.equal(e2ePart({}), 1);
    assert.equal(e2ePart({ [E2E_PART]: "3" }), 3);
    for (const wrong of ["", "0", "-1", "1.5", "two", String(MAX_PARTS + 1)]) assert.throws(() => e2ePart({ [E2E_PART]: wrong }), /part/, wrong);
  });

  it("each start all four of their servers at their own addresses", () => {
    const print = 'import config from "./playwright.config.ts"; console.log(JSON.stringify(config.webServer.map(({ url, port, env }) => [url ?? port, env.SUPABASE_URL, env.VINEXT_NO_DEV_LOCK])))';
    for (const part of [1, 2]) {
      const said = execFileSync(process.execPath, ["--input-type=module", "-e", print], { cwd: root, encoding: "utf8", env: { ...process.env, [E2E_PART]: String(part) } });
      const { signedOut, member, backend, devServer } = e2eAddresses(part);
      // vinext lets one development server run in a folder unless it is told otherwise.
      const servers = [[signedOut, "", null], [Number(new URL(backend).port), "", null], [member, backend, null], [devServer, backend, "1"]];
      assert.deepEqual(JSON.parse(said), servers);
    }
  });

  it("keep their stored pictures and prepared packages in their own folders, and look for no spare port", () => {
    for (const [path, storage] of [["vite.e2e.config.ts", /persistState: \{ path: e2eStorage\(process\.env\) \}/], ["vite.e2e-dev.config.ts", /persistState: \{ path: E2E_FOLDERS\.storage \}/]] as const) {
      const config = readFileSync(join(root, path), "utf8");
      assert.match(config, storage, path);
      assert.match(config, /inspectorPort: false/, path);
    }
    assert.match(readFileSync(join(root, "vite.e2e-dev.config.ts"), "utf8"), /cacheDir: E2E_FOLDERS\.devCache/);
    assert.doesNotMatch(readFileSync(join(root, "e2e/lighthouse.ts"), "utf8"), /createServer/);
  });
});

describe("the member screens' browsers", () => {
  it("are Chromium and WebKit, each at a phone, a large phone, a tablet both ways and a laptop", () => {
    const seen = memberProjects(E2E_ADDRESSES.member).map(({ use }) => `${use.defaultBrowserType} ${use.viewport?.width}`);
    const widths = [360, 390, 820, 1180, 1366];
    assert.deepEqual(seen.sort(), ["chromium", "webkit"].flatMap((name) => widths.map((width) => `${name} ${width}`)).sort());
  });

  // Every file here was read test by test, and Sunil said yes to it: nothing in it can come out differently at another size. One test
  // that looks, measures, scrolls or checks accessibility keeps its whole file off this list.
  it("run every file at all ten, but for the named ones whose result cannot depend on the size, which run at the phone and the laptop", () => {
    const at4 = ["add-rules", "device-photos", "first-response", "first-tap", "heic", "home", "policy", "resume", "settings-rules", "shared-phone", "sign-ins", "signed-links", "tags", "upload"];
    const files = readdirSync(join(root, "e2e")).filter((name) => MEMBER_SPECS.test(name));
    for (const { name, testMatch, testIgnore, use } of memberProjects(E2E_ADDRESSES.member)) {
      assert.equal(testMatch, MEMBER_SPECS, name);
      const leftOut = files.filter((file) => [testIgnore].flat().some((pattern) => pattern.test(file))).sort();
      assert.deepEqual(leftOut, [390, 1366].includes(use.viewport.width) ? [] : at4.map((file) => `member-${file}.spec.ts`), name);
    }
    for (const file of at4) assert.doesNotMatch(readFileSync(join(root, `e2e/member-${file}.spec.ts`), "utf8"), /axe\.ts/, `${file} checks accessibility, which belongs at all ten`);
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
