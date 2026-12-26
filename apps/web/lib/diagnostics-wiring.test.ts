import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";
import { APP_RELEASE } from "./app-release.ts";
import { contentPolicy } from "./content-policy.ts";
import { siteConfig } from "../vite.site.ts";
import { appSourceFiles } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const shipped = appSourceFiles(root).map((path) => relative(root, path));

describe("Sentry in the app", () => {
  it("is named by four files and no screen, so an app can put its own kit in their place", () => {
    assert.deepEqual(shipped.filter((path) => /from "@sentry\//.test(read(path))).sort(), ["lib/diagnostics-event.ts", "lib/diagnostics-relay.ts", "lib/diagnostics-sentry.ts", "lib/diagnostics-server.ts"]);
  });

  it("is given no recording of the screen, no timings, and nothing it gathers by itself", () => {
    for (const path of shipped) assert.doesNotMatch(read(path), /replayIntegration|browserTracing|tracesSampleRate|Sentry\.init|sendDefaultPii/, path);
  });

  it("adds no other site to the content policy, since reports go through our own address", () => {
    assert.doesNotMatch(contentPolicy({ code: "x", supabaseUrl: undefined }), /sentry/i);
  });

  it("starts before the page does, by the framework's own hook for that", () => {
    assert.match(read("instrumentation-client.ts"), /deviceDiagnostics\(\)\.watch\(\)/);
    assert.match(read("instrumentation.ts"), /export const onRequestError/);
  });

  it("is switched off with one setting, which is declared everywhere a secret is", () => {
    const env = config.worker.env as Record<string, { type: string }>;
    assert.equal(env.SENTRY_DSN?.type, "secret");
    assert.match(read("cloudflare-workers.d.ts"), /SENTRY_DSN\?: string/);
    // Empty here, and lib/e2e-env.ts empties every name in this file, so no test run can send a report.
    for (const file of [".dev.vars.example", "../../.env.example"]) assert.match(read(file), /^SENTRY_DSN=$/m, file);
  });

  it("is asked for by the server only through the check that a deploy made it", () => {
    for (const path of ["worker.ts", "app/api/v1/diagnostics/route.ts"]) assert.match(read(path), /relay: liveRelay\(env\.SENTRY_DSN\)/, path);
  });

  it("has both its limits counted by Cloudflare, each on its own", () => {
    const env = config.worker.env as Record<string, { type: string; namespace?: string }>;
    const limits = [env.DIAGNOSTICS_PER_ADDRESS, env.DIAGNOSTICS_IN_ALL];
    assert.deepEqual(limits.map((limit) => limit?.type), ["rate-limit", "rate-limit"]);
    assert.notEqual(limits[0]?.namespace, limits[1]?.namespace);
  });
});

describe("the version a report names", () => {
  it("is the commit that was built, and never one from a person's own computer", () => {
    assert.equal(APP_RELEASE, "local");
    const built = (env: Record<string, string>) => siteConfig({}, env).define?.__APP_RELEASE__;
    assert.equal(built({ APP_RELEASE: "58df1bf" }), '"58df1bf"');
    assert.equal(built({}), '""');
  });

  it("is on the page and not in a script, so a deploy that changes no script makes no phone download one again", () => {
    assert.match(read("app/layout.tsx"), /data-release=\{APP_RELEASE\}/);
    assert.deepEqual(shipped.filter((path) => /app-release/.test(read(path))).sort(), ["app/layout.tsx", "lib/diagnostics-relay.ts"]);
    assert.match(read("worker.ts"), /release: APP_RELEASE/);
  });
});
