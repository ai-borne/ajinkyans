import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { filesUnder } from "./source-files.ts";

// Where account deletion's powers may live. The service role and the storage keys stay on the server, the route only
// wires the real pieces to lib/account-delete.ts, and nothing the browser runs can reach either.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const ROUTE = "app/api/v1/account/delete/route.ts";

describe("account deletion boundary", () => {
  it("wires the route to the session, Turnstile with its own action, storage and the service role's admin delete", () => {
    const route = read(ROUTE);
    assert.match(route, /deleteAccount\(request, \{/);
    assert.match(route, /authedClient\(request\)/);
    assert.match(route, /verifyTurnstile\(\{[\s\S]*action: DELETE_ACCOUNT_ACTION/);
    assert.match(route, /deletePhotoObjects\(env, keys\)/);
    assert.match(route, /createServiceClient\(env\)\.auth\.admin\.deleteUser\(/);
    assert.doesNotMatch(route, /request\.json|searchParams|params/, "the route reads nothing from the request itself");
  });

  it("signs progress tokens with a key from the server-only service role key, and lists ids with own_photo_ids()", () => {
    assert.match(read(ROUTE), /secret: env\.SUPABASE_SERVICE_ROLE_KEY \?\? ""/);
    const member = read("lib/account-member.ts");
    assert.match(member, /rpc\("own_photo_ids"\)/);
    assert.doesNotMatch(member, /from\("photos"\)/);
    assert.doesNotMatch(read("lib/account-delete-progress.ts"), /NEXT_PUBLIC|console\./);
  });

  it("builds storage keys in one place, from photograph ids the database listed", () => {
    const steps = read("lib/account-delete.ts");
    assert.match(steps, /flatMap\(photoFileKeys\)/);
    assert.doesNotMatch(steps, /photos\/\$\{|`photos\//);
  });

  it("keeps the service role, the admin delete and the storage code out of everything the browser runs", () => {
    const browser = [...filesUnder(join(root, "components"), () => true), ...filesUnder(join(root, "view-models"), () => true)].filter(
      (path) => !/\.test\.tsx?$/.test(path),
    );
    for (const path of browser) {
      const source = readFileSync(path, "utf8");
      assert.doesNotMatch(source, /SERVICE_ROLE|createServiceClient|auth\.admin|@\/lib\/(http|r2|account-delete|account-delete-progress)"/, path);
    }
  });
});
