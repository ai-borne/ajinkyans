import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SESSION_ENDED_CODE } from "@ajinkyans/core/client";
import { noticingSessionEnd } from "./noticing-session-end.ts";

// Some screens read the database straight from the browser. Its answer has to be heard there too.
describe("an answer the database gives a screen", () => {
  const ask = async (status: number, body: unknown) => {
    let ended = 0;
    const given = Response.json(body, { status });
    const answer = await noticingSessionEnd(async () => given, () => void (ended += 1))("https://made-up.test");
    return { ended, body: await answer.json() };
  };

  it("ends the visit when it says that the session has ended, and is still handed on whole", async () => {
    const body = { code: SESSION_ENDED_CODE, message: "ended" };
    assert.deepEqual(await ask(401, body), { ended: 1, body });
  });

  it("does not for anything else, a pass that is only due for renewal included", async () => {
    for (const [status, code] of [[401, "PGRST303"], [403, "42501"], [200, SESSION_ENDED_CODE], [503, ""]] as const) assert.equal((await ask(status, { code })).ended, 0);
  });
});
