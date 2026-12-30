// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_PHOTOS_QUESTION, SESSION_ENDED_CODE, SLOW_DOWN_CODE } from "@ajinkyans/core";
import { askGonePhotos, GONE_PHOTOS_PATH } from "@ajinkyans/core/client";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { cardId } from "@/screen-test/photo-card";
import { POST } from "./route";

// Integration: the route with the real reading of the question. Only the session and the database are made up.
const world = vi.hoisted(() => ({ auth: null as unknown, checks: [] as unknown[] }));
vi.mock("@/lib/http", async () => ({
  json: (await import("@/lib/responses")).json,
  authedClient: async (_request: Request, options: unknown) => (world.checks.push(options), world.auth),
}));

const ASKED = [cardId(1), cardId(2), cardId(3)];
let queries: FakeQuery[];
function database(reply: FakeReply) {
  const fake = fakeService(() => reply);
  queries = fake.queries;
  world.auth = { client: fake.client, userId: "11111111-1111-4111-8111-111111111111", email: null };
}
const send = (body: string) => POST(new Request(`https://ajinkyans.test${GONE_PHOTOS_PATH}`, { method: "POST", body }));
const ask = (photoIds: unknown = ASKED) => send(JSON.stringify({ photoIds }));

beforeEach(() => {
  world.checks = [];
  database({ data: [{ id: ASKED[1] }] });
});

describe("asking which kept photographs are to go", () => {
  it("is one question to the database, through the member's own session, and one plain list", async () => {
    const response = await ask();
    expect([response.status, response.headers.get("cache-control")]).toEqual([200, "private, no-store"]);
    expect(await response.json()).toEqual({ gone: [ASKED[1]] });
    expect(queries.map(({ rpc, args }) => [rpc, args])).toEqual([["photos_not_shown", { p_ids: ASKED }]]);
    expect(world.checks).toEqual([{ check: "local" }]);
  });

  it("is an answer that the phone understands", async () => {
    expect(await askGonePhotos((_path, init) => send(String(init.body)), ASKED)).toEqual([ASKED[1]]);
    database({ data: [] });
    expect(await askGonePhotos((_path, init) => send(String(init.body)), ASKED)).toEqual([]);
  });

  it("asks the database nothing for a question that is not one", async () => {
    const tooMany = Array.from({ length: KEPT_PHOTOS_QUESTION.ids + 1 }, (_, n) => cardId(n));
    for (const wrong of [[], tooMany, ["x"], cardId(1), null]) {
      const response = await ask(wrong);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: apiErrors.badPhotoRequest });
    }
    expect((await send("{")).status).toBe(400);
    expect(queries).toEqual([]);
  });

  it("is refused to somebody who is not signed in", async () => {
    world.auth = { error: Response.json({}, { status: 401 }) };
    expect((await ask()).status).toBe(401);
    expect(queries).toEqual([]);
  });

  it("says signed out, wait, or failed, and never an empty list in place of an answer", async () => {
    const answers: [FakeReply, number, string][] = [
      [{ error: { code: SESSION_ENDED_CODE, message: "ended" } }, 401, copy.errors.signInRequired],
      [{ error: { code: SLOW_DOWN_CODE, message: "too many" } }, 429, apiErrors.slowDown],
      [{ error: { code: "42501", message: "secret detail" } }, 503, apiErrors.feedFailed],
      [{ data: null }, 503, apiErrors.feedFailed],
      ["throws", 503, apiErrors.feedFailed],
    ];
    for (const [reply, status, error] of answers) {
      database(reply);
      const response = await ask();
      expect([response.status, await response.json()]).toEqual([status, { error }]);
    }
  });
});
