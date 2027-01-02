import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { sessionCookieOptions } from "./session-cookie.ts";
import { SITE_ORIGIN } from "./site-origin.ts";
import { appSourceFiles } from "./source-files.ts";

describe("the cookie that keeps a member signed in", () => {
  it("travels over https alone on the live site, and works on a computer that has no https", () => {
    assert.deepEqual(sessionCookieOptions(SITE_ORIGIN), { secure: true });
    for (const address of ["http://localhost:5173", undefined, ""]) assert.deepEqual(sessionCookieOptions(address), { secure: false }, String(address));
  });

  it("is written with these options wherever the app makes a client that writes it", () => {
    const root = join(import.meta.dirname, "..");
    const makers = [...appSourceFiles(root), join(root, "middleware.ts")].flatMap((file) => {
      const calls = readFileSync(file, "utf8").match(/create(?:Server|Browser)Client(?:<\w+>)?\([\s\S]*?\n/g) ?? [];
      return calls.map(() => file);
    });
    assert.deepEqual(makers.map((file) => relative(root, file)).sort(), ["lib/browser-client.ts", "lib/http.ts", "middleware.ts"]);
    for (const file of makers) assert.match(readFileSync(file, "utf8"), /cookieOptions: sessionCookieOptions\(/, file);
  });
});
