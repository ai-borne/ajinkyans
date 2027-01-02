import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FINISH_SIGN_OUT_PATH, askToFinishSignOut } from "./sign-out-request.ts";

describe("asking the server to finish a sign-out", () => {
  it("asks once, by POST, and hands on what the server says", async () => {
    const asked: unknown[] = [];
    for (const finished of [true, false]) {
      assert.equal(await askToFinishSignOut(async (path, init) => (asked.push([path, init?.method]), Response.json({ finished }))), finished);
    }
    assert.deepEqual(asked, [[FINISH_SIGN_OUT_PATH, "POST"], [FINISH_SIGN_OUT_PATH, "POST"]]);
  });

  it("never says that it is finished without the server's word", async () => {
    const answers = [async () => Response.json({ finished: true }, { status: 503 }), async () => new Response("<html>"), async () => Response.json({}), async () => { throw new TypeError("offline"); }];
    for (const answer of answers) assert.equal(await askToFinishSignOut(answer), false);
  });
});
