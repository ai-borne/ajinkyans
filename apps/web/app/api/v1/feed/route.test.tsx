// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ENDED_CODE, SLOW_DOWN_CODE, photoImagePath, photoVersion, type PhotoLink } from "@ajinkyans/core";
import { PHOTO_PAGE_SIZE, feedPagePath, type FeedPageRequest } from "@ajinkyans/core/client";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { readPhotoLink } from "@/lib/photo-link";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { postOf } from "@/screen-test/photo-post";
import { GET } from "./route";

// Integration: the route with the real reading, checking and signing code. Only the session and the database are made up.
const ME = "11111111-1111-4111-8111-111111111111";
const UPLOADER = "22222222-2222-4222-8222-222222222222";
const SECRET = "made-up-link-secret-for-this-test-only";

const world = vi.hoisted(() => ({ env: {} as Record<string, unknown>, auth: null as unknown, checks: [] as unknown[] }));
vi.mock("@/lib/env", () => ({ workerEnv: () => world.env }));
vi.mock("@/lib/http", async () => ({
  json: (await import("@/lib/responses")).json,
  authedClient: async (_request: Request, options: unknown) => (world.checks.push(options), world.auth),
}));

const photo = (id: string) => ({ ...photoCard(id), like_count: 2, liked_by_me: true, moderation_status: "clear" });
const row = { ...postOf([photoCard(cardId(1), { uploader_id: UPLOADER })], { photo_count: 5 }), uploader_school_number: "1204", photos: [photo(cardId(1)), photo(cardId(2))] };
let queries: FakeQuery[];

function database(reply: FakeReply) {
  const fake = fakeService(() => reply);
  queries = fake.queries;
  world.auth = { client: fake.client, userId: ME, email: null };
}

const ask = (path: string) => GET(new Request(`https://ajinkyans.test${path}`));
const page = (request: FeedPageRequest = {}) => ask(feedPagePath(request));

beforeEach(() => {
  world.env = { PHOTO_LINK_SECRET: SECRET };
  world.checks = [];
  database({ data: [row] });
});

type Answer = { posts: (typeof row & { photos: { id: string; link: PhotoLink }[] })[] };
const posts = async () => ((await (await page()).json()) as Answer).posts;

describe("a page of posts", () => {
  it("is read through the member's own session in one call, a page of the fixed size", async () => {
    const response = await page();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const { posts: listed } = (await response.json()) as Answer;
    expect(listed.map(({ id, photo_count, photos }) => [id, photo_count, photos.map((each) => each.id)])).toEqual([[row.id, 5, [cardId(1), cardId(2)]]]);
    expect(queries.map(({ rpc }) => rpc)).toEqual(["feed_posts"]);
    expect(queries[0]!.args).toMatchObject({ p_limit: PHOTO_PAGE_SIZE });
    expect(world.checks).toEqual([{ check: "local" }]);
  });

  it("gives each photograph a link that works for this member and nobody else", async () => {
    for (const { id, updated_at, link } of (await posts())[0]!.photos) {
      const url = new URL(photoImagePath(id, "display", photoVersion(updated_at), link), "https://ajinkyans.test").href;
      const asked = { secret: SECRET, id, variant: "display", url, now: Date.now() };
      expect(await readPhotoLink({ ...asked, memberId: ME })).toEqual({ version: photoVersion(updated_at), uploaderId: UPLOADER });
      expect(await readPhotoLink({ ...asked, memberId: UPLOADER })).toBeNull();
    }
  });

  it("still comes, without links, while the secret is not set", async () => {
    world.env = {};
    const [post] = await posts();
    expect(post!.photos).toHaveLength(2);
    expect(post!.photos[0]).not.toHaveProperty("link");
  });

  it("holds nobody's school number, whatever the database might one day send", async () => {
    expect(JSON.stringify(await posts())).not.toMatch(/1204|school_number/);
  });

  it("is one post with every photograph in it when it is asked for by itself, and only by an id", async () => {
    await page({ postId: row.id });
    expect(queries[0]!.args).toMatchObject({ p_post_id: row.id });
    expect((await ask("/api/v1/feed?post=everyone")).status).toBe(400);
  });

  it("carries every filter and the place to go on from to the database", async () => {
    await page({ batchYear: 1998, decade: 1990, house: "karve", occasion: "sports", schoolNumber: "1204", cursor: { createdAt: row.created_at, id: row.id } });
    expect(queries[0]!.args).toMatchObject({
      p_batch: 1998, p_decade: 1990, p_house: "karve", p_occasion: "sports", p_school_number: "1204",
      p_cursor_created_at: row.created_at, p_cursor_id: row.id,
    });
  });

  it("is the member's own when they ask for theirs, by the sign-in and never by a name in the address", async () => {
    await page({ mine: true });
    expect(queries[0]!.args).toMatchObject({ p_uploader: ME });
    await page();
    expect(queries[1]!.args).toMatchObject({ p_uploader: null });
    expect((await ask(`/api/v1/feed?uploader=${UPLOADER}`)).status).toBe(400);
    expect(queries).toHaveLength(2);
  });
});

describe("a page of posts that is refused", () => {
  it("asks the database nothing for a filter or a page size the server does not know", async () => {
    for (const query of ["batch=19", "batch=1998&batch=1999", "decade=1995", "house=x", "limit=500", "p_limit=500", "createdAt=2021-01-01T00:00:00Z", "id=1&createdAt=x", "schoolNumber=1%3B"]) {
      const response = await ask(`/api/v1/feed?${query}`);
      expect(response.status, query).toBe(400);
      expect(await response.json()).toEqual({ error: apiErrors.badFeedRequest });
    }
    expect(queries).toEqual([]);
  });

  it("is refused to somebody who is not signed in", async () => {
    world.auth = { error: Response.json({}, { status: 401 }) };
    expect((await page()).status).toBe(401);
    expect(queries).toEqual([]);
  });

  it("says signed out, which has the phone wipe what it keeps, when the database says that the session has ended", async () => {
    database({ error: { code: SESSION_ENDED_CODE, message: "ended" } });
    const response = await page();
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: copy.errors.signInRequired });
  });

  it("asks a member who read far too many pages in the hour to wait, and does not call it a fault", async () => {
    database({ error: { code: SLOW_DOWN_CODE, message: "too many" } });
    const response = await page();
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: apiErrors.slowDown });
  });

  it("says only that it failed when the database fails, so a failure is never an empty archive", async () => {
    for (const reply of [{ error: { message: "secret detail" } }, "throws"] as const) {
      database(reply);
      const response = await page();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: apiErrors.feedFailed });
    }
  });
});
