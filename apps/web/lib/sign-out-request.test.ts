import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FINISH_SIGN_OUT_PATH, SIGN_OUT_OUTCOMES, SIGN_OUT_PATH, signOutAnswer } from "@ajinkyans/core/sign-out";
import { askToFinishSignOut } from "./sign-out-request.ts";

it("the two addresses of a sign-out are where its routes are", () => {
  for (const path of [SIGN_OUT_PATH, FINISH_SIGN_OUT_PATH]) assert.ok(existsSync(join(import.meta.dirname, "../app", path, "route.ts")), path);
});

describe("asking the server to finish a sign-out", () => {
  it("asks once, by POST, and hands on what the server says", async () => {
    const asked: unknown[] = [];
    for (const outcome of SIGN_OUT_OUTCOMES) {
      assert.equal(await askToFinishSignOut(async (path, init) => (asked.push([path, init?.method]), Response.json(signOutAnswer(outcome)))), outcome);
    }
    assert.deepEqual(asked, SIGN_OUT_OUTCOMES.map(() => [FINISH_SIGN_OUT_PATH, "POST"]));
  });

  it("has no answer without the server's own word", async () => {
    const answers = [
      async () => Response.json(signOutAnswer("finished"), { status: 503 }),
      async () => new Response("<html>"),
      async () => Response.json(null),
      async () => Response.json({}),
      async () => Response.json({ finished: true }),
      async () => Response.json({ finished: true, outcome: "all done" }),
      async () => { throw new TypeError("offline"); },
    ];
    for (const answer of answers) assert.equal(await askToFinishSignOut(answer), null);
  });
});
