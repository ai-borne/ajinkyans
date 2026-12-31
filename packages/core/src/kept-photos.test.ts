import { describe, expect, it, vi } from "vitest";
import { KEPT_PHOTOS_ANSWER_MS, KEPT_PHOTOS_QUESTION } from "./constants";
import { askGonePhotos, GONE_PHOTOS_PATH } from "./kept-photos";
import { keptPhotosSchema } from "./schemas";

const id = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
const [ONE, TWO, THREE, OTHER] = [id(1), id(2), id(3), id(9)];
const ASKED = [ONE, TWO, THREE];
const told = (body: unknown, init?: ResponseInit) => askGonePhotos(async () => Response.json(body, init), ASKED);

describe("asking which kept photographs are to go", () => {
  it("sends the ids to the one address, and gives back those the server names", async () => {
    const ask = vi.fn(async (_path: string, _init?: RequestInit) => Response.json({ gone: [THREE, ONE] }));
    expect(await askGonePhotos(ask, ASKED)).toEqual([THREE, ONE]);
    const [path, init] = ask.mock.calls[0]!;
    expect([path, init?.method]).toEqual([GONE_PHOTOS_PATH, "POST"]);
    expect(keptPhotosSchema.parse(JSON.parse(String(init?.body)))).toEqual({ photoIds: ASKED });
    expect(await told({ gone: [] })).toEqual([]);
  });

  it.each([
    ["a list that is not there", {}],
    ["no list", { gone: "all" }],
    ["nothing", null],
    ["a bare list", [ONE]],
    ["something more beside the list", { gone: [ONE], more: true }],
    ["one that was not asked", { gone: [ONE, OTHER] }],
    ["one named twice", { gone: [ONE, ONE] }],
    ["more than were asked", { gone: [ONE, TWO, THREE, OTHER] }],
    ["something that is no id", { gone: [ONE, null] }],
  ])("takes %s for no answer at all", async (_, body) => {
    expect(await told(body)).toBeNull();
  });

  it("takes an error, a page, a half answer or no line for no answer at all, whatever is in it", async () => {
    for (const status of [201, 206, 400, 401, 403, 404, 429, 500, 503]) expect(await told({ gone: [ONE] }, { status }), String(status)).toBeNull();
    for (const text of ["", "<!doctype html><p>Sign in to the hotel's network</p>", `{"gone":["${ONE}","${TWO.slice(0, 9)}`]) {
      expect(await askGonePhotos(async () => new Response(text), ASKED), text).toBeNull();
    }
    expect(await askGonePhotos(() => Promise.reject(new TypeError("offline")), ASKED)).toBeNull();
  });
});

describe("the question the server takes", () => {
  const many = (count: number) => ({ photoIds: Array.from({ length: count }, (_, n) => id(n)) });
  it("does not wait for ever: no answer in time, or half of one, is no answer, and the next question can be asked", async () => {
    vi.useFakeTimers();
    try {
      for (const silent of [() => new Promise<Response>(() => {}), async () => new Response(new ReadableStream())]) {
        const heard = vi.fn();
        void askGonePhotos(silent, ASKED).then(heard);
        await vi.advanceTimersByTimeAsync(KEPT_PHOTOS_ANSWER_MS - 1);
        expect(heard).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(heard).toHaveBeenCalledWith(null);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("is a list of ids, one at least and no more than one question holds, and nothing else", () => {
    for (const good of [many(1), many(KEPT_PHOTOS_QUESTION.ids)]) expect(keptPhotosSchema.safeParse(good).success).toBe(true);
    for (const bad of [many(0), many(KEPT_PHOTOS_QUESTION.ids + 1), {}, { photoIds: ["x"] }, { photoIds: ONE }, { ...many(1), memberId: ONE }]) {
      expect(keptPhotosSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
  });
});
