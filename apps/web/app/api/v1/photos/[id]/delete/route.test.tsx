import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { POST as deletePost } from "../../../posts/[id]/delete/route";
import { POST as deletePhoto } from "./route";

// The real routes and the real removePhoto() and removePost(), with only the sign-in and the database client made up. A route must remove by
// asking the database's own removal function, and never by updating the row itself: a direct update is refused
// for everyone by the row rules.
let answer: { data: unknown; error: unknown } = { data: "ok", error: null };
let asked: { name: string; args: unknown }[] = [];
let tables: string[] = [];
let signedIn = true;
let thrown = false;

vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () => {
    if (!signedIn) return { error: Response.json({ error: "sign in" }, { status: 401 }) };
    const client = {
      rpc: async (name: string, args: unknown) => {
        asked.push({ name, args });
        if (thrown) throw new Error("network");
        return answer;
      },
      from(table: string) {
        tables.push(table);
        return {};
      },
    };
    return { client, userId: "u1", email: null };
  },
}));

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

const routes = [
  { what: "photograph", path: "photos", POST: deletePhoto, asks: { name: "remove_photo", args: { p_photo_id: id } }, sentence: apiErrors.cannotRemove },
  { what: "post", path: "posts", POST: deletePost, asks: { name: "remove_post", args: { p_post_id: id } }, sentence: apiErrors.cannotRemovePost },
];

beforeEach(() => {
  answer = { data: id, error: null };
  asked = [];
  tables = [];
  signedIn = true;
  thrown = false;
});
afterEach(() => vi.clearAllMocks());

describe.each(routes)("the delete route of a $what", ({ path, POST, asks, sentence }) => {
  const call = (asked = id) =>
    POST(new Request(`http://localhost/api/v1/${path}/${asked}/delete`, { method: "POST" }), { params: Promise.resolve({ id: asked }) });

  it("removes it by asking the database's removal function with its id, and touches no table itself", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(asked).toEqual([asks]);
    expect(tables).toEqual([]);
  });

  it("refuses with the usual sentence when the database removes nothing, so a member who may not never gets a yes", async () => {
    answer = { data: null, error: null };
    const response = await call();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: sentence });
  });

  it("answers 400 with the same sentence when the call goes wrong, an error or a throw, and never says removed", async () => {
    answer = { data: id, error: { message: "boom" } };
    for (const failing of [false, true]) {
      thrown = failing;
      const response = await call();
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: sentence });
    }
  });

  it("answers 401 before asking the database anything when nobody is signed in", async () => {
    signedIn = false;
    expect((await call()).status).toBe(401);
    expect(asked).toEqual([]);
  });

  it("leaves it to the database to turn down an id that is not an id, with the same sentence and no detail", async () => {
    answer = { data: null, error: { message: 'invalid input syntax for type uuid: "x"' } };
    const response = await call("not-an-id");
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain("uuid");
  });
});
