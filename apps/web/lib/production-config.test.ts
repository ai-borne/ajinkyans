import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";
import { ALIAS_HOSTS, SITE_HOST, SITE_ORIGIN } from "./site-origin.ts";

type Worker = { domains?: string[]; workersDev?: boolean; previewUrls?: boolean; placement?: unknown; observability?: Record<string, unknown> };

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

describe("where the deployed worker runs", () => {
  // Without this it runs wherever the visitor's internet provider enters Cloudflare, which for some in India is Europe, and
  // every database call then crosses the world and back.
  it("is next to the database, in the region its runbook names", () => {
    const region = /^- Region: `([^`]+)`/m.exec(read("../../docs/runbooks/database.md"))?.[1];
    assert.ok(region);
    assert.deepEqual(worker.placement, { region: `aws:${region}` });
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
  // Supabase compares the whole address, and sign-in sends "/auth/callback?next=...". The live site passes because its host
  // is the Site URL. A computer's needs the ** at the end, or signing in there would end on the live site.
  it("are the live site as the Site URL, and a local entry that accepts what sign-in sends", () => {
    assert.match(read("view-models/use-login.ts"), /\/auth\/callback\?next=/);
    for (const path of ["../../docs/runbooks/first-deploy.md", "../../docs/runbooks/database.md"]) {
      const text = read(path);
      assert.ok(text.includes(`Site URL \`${SITE_ORIGIN}\``), path);
      assert.ok(text.includes(`\`${SITE_ORIGIN}/auth/callback\``), path);
      assert.ok(text.includes("`http://localhost:5173/auth/callback**`"), path);
    }
  });
});
