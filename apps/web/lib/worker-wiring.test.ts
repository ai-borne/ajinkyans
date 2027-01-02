import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";

const root = join(import.meta.dirname, "..");
const code = (path: string) => readFileSync(join(root, path), "utf8").replace(/\/\/.*$/gm, "");

describe("the worker entry and its timing wrapper", () => {
  it("starts the deployed worker at our own entry file, which exists", () => {
    const entrypoint = (config.worker as { entrypoint?: string }).entrypoint;
    assert.equal(entrypoint, "./worker.ts");
    assert.ok(existsSync(join(root, entrypoint)));
  });

  it("wraps the framework's own handler, and still exports everything it exports", () => {
    const worker = code("worker.ts");
    assert.match(worker, /import \w+ from "vinext\/server\/fetch-handler"/);
    assert.match(worker, /export \* from "vinext\/server\/fetch-handler"/);
    assert.match(worker, /withServerTiming\(/);
  });

  it("can be switched off with the SERVER_TIMING secret, which is declared everywhere a secret is", () => {
    assert.match(code("worker.ts"), /SERVER_TIMING === "off"/);
    assert.equal((config.worker.env as Record<string, { type: string }>).SERVER_TIMING?.type, "secret");
    assert.match(code("cloudflare-workers.d.ts"), /SERVER_TIMING\?: string/);
    assert.match(readFileSync(join(root, ".dev.vars.example"), "utf8"), /^SERVER_TIMING=on$/m);
  });

  it("only counts stray files unless ERASE_STRAY_FILES says otherwise, which is declared everywhere a secret is and off in the example", () => {
    assert.equal((config.worker.env as Record<string, { type: string }>).ERASE_STRAY_FILES?.type, "secret");
    assert.match(code("cloudflare-workers.d.ts"), /ERASE_STRAY_FILES\?: string/);
    assert.match(readFileSync(join(root, ".dev.vars.example"), "utf8"), /^ERASE_STRAY_FILES=$/m);
  });

  it("gives the safety headers this deployment's own database address, and hands on the request they made", () => {
    const worker = code("worker.ts");
    assert.match(worker, /withSecurityHeaders\([\s\S]*\{\s*supabaseUrl: env\.SUPABASE_URL,\s*devServer: DEV_SERVER,?\s*\}/);
    // The code is on the request the wrapper passes in; the outer one still holds whatever the visitor sent.
    assert.match(worker, /async \(asked\) => canonicalRedirect\(new URL\(asked\.url\)\) \?\? \(await workerFile\(asked, env\.ASSETS\)\) \?\? timed\(asked\)/);
    assert.match(worker, /inner\.fetch\(timedRequest, env, context\)/);
  });
});
