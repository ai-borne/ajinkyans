import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { safeFile } from "@ajinkyans/core/diagnostics";
import { siteConfig } from "../vite.site.ts";
import { mapsIn, setMapsAside, sourceMapPlan, uploadSteps } from "./source-maps.ts";

// A source map holds our code as it was written. It goes to Sentry, which needs it to say where something broke, and never to the site.

let world = "";
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(world, path)), { recursive: true });
  writeFileSync(join(world, path), text);
};
before(() => {
  world = mkdtempSync(join(tmpdir(), "maps-test-"));
  put("build/assets/_next/static/chunks/v2-a.js", "go();");
  put("build/assets/_next/static/chunks/v2-a.js.map", "{}");
  put("build/assets/_next/static/css/v2-b.css", "p{}");
  put("build/assets/_next/static/workers/d-1.js", "open();");
  put("build/assets/_next/static/workers/d-1.js.map", "{}");
  put("build/bundle/index.js", "serve();\n//# sourceMappingURL=index.js.map");
  put("build/bundle/index.js.map", "{}");
  put("build/bundle/_next/static/route-c.js", "answer();\n//# sourceMappingURL=route-c.js.map");
  put("build/bundle/_next/static/route-c.js.map", "{}");
  setMapsAside(join(world, "build"), join(world, "aside"));
});
after(() => rmSync(world, { recursive: true, force: true }));

const read = (path: string) => readFileSync(join(world, path), "utf8");

describe("the source maps of a deploy", () => {
  it("are taken out of everything the site serves, and nothing else is changed", () => {
    assert.deepEqual(mapsIn(join(world, "build/assets")), []);
    assert.equal(read("build/assets/_next/static/chunks/v2-a.js"), "go();");
    assert.equal(read("build/assets/_next/static/workers/d-1.js"), "open();");
    assert.ok(existsSync(join(world, "build/assets/_next/static/css/v2-b.css")));
    assert.ok(existsSync(join(world, "build/bundle/index.js.map")));
  });

  it("lie beside a copy of their script that names them, which is how the upload finds the pairs", () => {
    assert.equal(read("aside/browser/chunks/v2-a.js"), "go();\n//# sourceMappingURL=v2-a.js.map\n");
    assert.equal(read("aside/browser/chunks/v2-a.js.map"), "{}");
    assert.equal(read("aside/browser/workers/d-1.js"), "open();\n//# sourceMappingURL=d-1.js.map\n");
    assert.equal(read("aside/worker/index.js"), read("build/bundle/index.js"));
    assert.ok(existsSync(join(world, "aside/worker/_next/static/route-c.js.map")));
  });

  it("are filed under the version, and under the very names the reports use", () => {
    const steps = uploadSteps("/aside", "58df1bf").map((step) => step.join(" "));
    assert.equal(steps.length, 2);
    for (const step of steps) assert.match(step, /^sourcemap upload .*--release 58df1bf .*--no-rewrite/);
    const prefixes = steps.map((step) => /--url-prefix (\S+)/.exec(step)?.[1]);
    // Sentry's tool puts the name straight after the prefix, with nothing between them.
    assert.equal(safeFile("https://ajinkyans.com/_next/static/chunks/v2-a.js"), `${prefixes[0]}chunks/v2-a.js`);
    assert.equal(safeFile("file:///somewhere/bundle/_next/static/route-c.js"), `${prefixes[1]}_next/static/route-c.js`);
  });

  it("are made for the browser's scripts only when a deploy asks, and then no script names one", () => {
    const made = (env: Record<string, string>) => siteConfig({}, env).environments?.client?.build?.sourcemap;
    assert.equal(made({}), false);
    assert.equal(made({ SOURCE_MAPS: "on" }), "hidden");
  });

  it("need both settings, are done without when one is missing, and the key is never in a message", () => {
    assert.deepEqual(sourceMapPlan({ SENTRY_AUTH_TOKEN: "key", SENTRY_ORG: "org" }).env, {
      SENTRY_AUTH_TOKEN: "key", SENTRY_ORG: "org", SENTRY_PROJECT: "ajinkyans", SENTRY_CLI_NO_TELEMETRY: "1", DO_NOT_TRACK: "1",
    });
    for (const local of [{}, { SENTRY_AUTH_TOKEN: "very-secret" }, { SENTRY_AUTH_TOKEN: " ", SENTRY_ORG: "org" }]) {
      const plan = sourceMapPlan(local);
      assert.equal(plan.env, null);
      assert.match(plan.notes.join(), /SENTRY_AUTH_TOKEN|SENTRY_ORG/);
      assert.doesNotMatch(plan.notes.join(), /very-secret/);
    }
  });
});
