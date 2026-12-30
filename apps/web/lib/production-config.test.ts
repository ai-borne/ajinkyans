import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";
import { WORKERS_FOLDER } from "./built-files.ts";
import { ALIAS_HOSTS, SITE_HOST, SITE_ORIGIN } from "./site-origin.ts";
import { filesUnder } from "./source-files.ts";

type Worker = { domains?: string[]; workersDev?: boolean; previewUrls?: boolean; placement?: unknown; observability?: Record<string, unknown>; assets?: { runWorkerFirst?: string[] } };

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const worker = config.worker as Worker;

describe("how the deployed worker is reached", () => {
  it("answers on the site's address and every other name it has", () => {
    assert.deepEqual(worker.domains, [SITE_HOST, ...ALIAS_HOSTS]);
  });

  it("answers on no second public address, which would skip the domain's own protection", () => {
    assert.equal(worker.workersDev, false);
    assert.equal(worker.previewUrls, false);
  });

  it("sends other names to the real one, and adds the safety headers, before the framework sees a request", () => {
    const code = read("worker.ts");
    assert.match(code, /canonicalRedirect\(/);
    assert.match(code, /withSecurityHeaders\(/);
  });
});

describe("what answers for a file", () => {
  const first = worker.assets?.runWorkerFirst ?? [];
  const covers = (path: string) => first.some((rule) => (rule.endsWith("/*") ? path.startsWith(rule.slice(0, -1)) : path === rule));

  it("is the worker for every file in public/, so each carries the safety headers and leads to the real address", () => {
    const files = filesUnder(join(root, "public")).map((file) => `/${relative(join(root, "public"), file)}`);
    assert.ok(files.length > 5);
    for (const file of files) assert.ok(covers(file), file);
  });

  it("is the worker for the HEIC decoder, or it would run without its own policy", () => {
    assert.ok(covers(`/${WORKERS_FOLDER}/v2-abc.js`));
  });

  // Cloudflare answers for a path left out with "!" all by itself, a missing file too, and lets a phone keep that answer for a year.
  it("is the worker for a script that is missing, so no path is left out of its reach", () => {
    assert.ok(first.length > 0);
    for (const rule of first) assert.ok(!rule.startsWith("!"), rule);
    assert.equal(covers("/_next/static/chunks/a.js"), false);
  });
});

describe("where the deployed worker runs", () => {
  // Measured on the live site (docs/audits/first-deploy-results.md): a fixed place next to the database made each call shorter,
  // but the extra trip to it cost more than a screen's one call saves.
  it("is where the visitor enters Cloudflare, not one fixed place", () => {
    assert.equal(worker.placement, undefined);
  });
});

describe("what the deployed worker's logs keep", () => {
  it("are on, so errors can be read in the dashboard", () => {
    assert.equal(worker.observability?.enabled, true);
  });

  it("never keep a request's address: a family link's token and a sign-in code are in it", () => {
    assert.equal(worker.observability?.redactQueryString, true);
    assert.deepEqual(worker.observability?.logs, { enabled: true, invocationLogs: false });
    assert.deepEqual(worker.observability?.traces, { enabled: false });
  });
});

describe("the deploy command", () => {
  const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };

  it("is not called deploy, which pnpm keeps for a command of its own", () => {
    assert.equal(scripts.deploy, undefined);
    assert.match(scripts["deploy:production"] ?? "", /scripts\/deploy-production\.ts$/);
  });

  it("is the one the README and the runbook give", () => {
    for (const path of ["../../README.md", "../../docs/runbooks/first-deploy.md"]) {
      assert.match(read(path), /pnpm --filter web deploy:production/, path);
      assert.doesNotMatch(read(path), /pnpm --filter web deploy(?!:production)/, path);
    }
  });
});

describe("the sign-in addresses the runbooks give Supabase", () => {
  // Supabase compares the whole address, so sign-in sends exactly what is on its list and adds nothing. With a * there, a sign-in
  // code could be sent to an address nobody chose.
  // Nobody signs in on their own computer any more, and an address on the list that nobody uses is one more place for a code to go.
  it("are the live site's own, exact and with no wildcard, and none on somebody's own computer", () => {
    assert.match(read("view-models/use-login.ts"), /redirectTo: `\$\{window\.location\.origin\}\/auth\/callback`/);
    assert.match(read("view-models/use-connect-sign-in.ts"), /CONNECTED_PATH = "\/auth\/connected"/);
    for (const path of ["../../docs/runbooks/first-deploy.md", "../../docs/runbooks/database.md"]) {
      const text = read(path);
      assert.ok(text.includes(`\`${SITE_ORIGIN}/auth/connected\``), path);
      assert.ok(text.includes(`Site URL \`${SITE_ORIGIN}\``), path);
      assert.ok(text.includes(`\`${SITE_ORIGIN}/auth/callback\``), path);
      assert.doesNotMatch(text, /https?:\/\/(localhost|127\.0\.0\.1)/, path);
      assert.doesNotMatch(text, /https?:\/\/[^\s`]*\*/, path);
    }
  });
});
