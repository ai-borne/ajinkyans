import assert from "node:assert/strict";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { build } from "vite";
import { DEV_SERVER } from "./dev-server.ts";

// The content policy is looser on the development server (lib/content-policy.ts), so a build must never take itself for one,
// whatever the shell that builds it has set. e2e/dev-server.spec.ts proves the other half: the real server is recognised.

const shell: Record<string, string | undefined> = process.env;
const before = shell.NODE_ENV;

async function builtValue(mode: string): Promise<unknown> {
  const result = await build({
    configFile: false,
    envDir: false,
    logLevel: "silent",
    mode,
    build: { write: false, ssr: join(import.meta.dirname, "dev-server.ts") },
  });
  assert.ok("output" in result);
  const { code } = result.output[0];
  assert.doesNotMatch(code, /import\.meta/, "the build left the question open");
  return ((await import(`data:text/javascript,${encodeURIComponent(code)}`)) as { DEV_SERVER: unknown }).DEV_SERVER;
}

describe("a build", () => {
  after(() => {
    if (before === undefined) delete shell.NODE_ENV;
    else shell.NODE_ENV = before;
  });

  for (const setting of ["production", "development", "test"]) {
    it(`never takes itself for the development server, with the mode and NODE_ENV set to ${setting}`, async () => {
      shell.NODE_ENV = setting;
      assert.equal(await builtValue(setting), false);
    });
  }

  it("nor does code run with no server at all", () => {
    assert.equal(DEV_SERVER, false);
  });
});
