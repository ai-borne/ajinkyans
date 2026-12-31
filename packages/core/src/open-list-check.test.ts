import { describe, expect, it, vi } from "vitest";
import { DEVICE_PHOTO_LIMITS } from "./device-photos";
import { KEPT_PHOTOS_AGAIN_MS, KEPT_PHOTOS_QUESTION, KEPT_PHOTOS_REST_MS, LIST_QUESTIONS, LISTS_FRESH_MS } from "./constants";
import { makeOpenListCheck } from "./open-list-check";

const id = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
const ids = (from: number, count: number) => Array.from({ length: count }, (_, n) => id(from + n));
const { screenAgainMs, allAgainMs, atOnce, oneBackMs } = LIST_QUESTIONS;
const LIST = "the feed";

/** A list that has loaded this many, with nine in the middle on the screen, and a server that knows which are gone. */
function world({ loaded = 120, screenFrom = 60 } = {}) {
  let clock = 1_000_000;
  const at = { gone: new Set<string>(), trouble: null as (() => Response | Promise<Response>) | null };
  const questions: string[][] = [];
  const told: string[][] = [];
  const check = makeOpenListCheck(() => clock);
  const list = { onScreen: ids(screenFrom, 9), loaded: ids(0, loaded) };
  const ask = vi.fn(async (_path: string, init: RequestInit) => {
    const { photoIds } = JSON.parse(String(init.body)) as { photoIds: string[] };
    questions.push(photoIds);
    return at.trouble ? at.trouble() : Response.json({ gone: photoIds.filter((one) => at.gone.has(one)) });
  });
  return {
    at,
    list,
    questions,
    told,
    check,
    later: (ms: number) => (clock += ms),
    async back(key = LIST) {
      const before = questions.length;
      await check.comesBack(key, list, ask, (gone) => told.push(gone));
      return questions.slice(before);
    },
  };
}

describe("a member who comes back to an open list", () => {
  it("is asked for about all of it, those on the screen first, in questions the server takes, each photograph once", async () => {
    const { back, list, told } = world();
    const asked = await back();
    expect(asked.map(({ length }) => length)).toEqual([50, 50, 20]);
    expect(asked[0]!.slice(0, 9)).toEqual(list.onScreen);
    expect(asked.flat().sort()).toEqual([...list.loaded].sort());
    expect(told).toEqual([]);
  });

  it.each([["first", 3], ["middle", 70], ["last", 119]])("is told of one that is gone from the %s page at that first return", async (_, n) => {
    const { at, back, told } = world();
    at.gone.add(id(n));
    await back();
    expect(told).toEqual([[id(n)]]);
  });

  it("is asked for within the first minute only about those on the screen, in one question, and never twice in twenty seconds", async () => {
    const { back, later, list } = world();
    await back();
    later(screenAgainMs - 1);
    expect(await back()).toEqual([]);
    later(1);
    expect(await back()).toEqual([list.onScreen]);
    later(screenAgainMs - 1);
    expect(await back()).toEqual([]);
    later(allAgainMs - 2 * screenAgainMs + 1);
    expect((await back()).flat()).toHaveLength(list.loaded.length);
  });

  it("is not kept waiting by a screen that shows more than one question holds, or by nothing on it", async () => {
    const { back, later, list } = world();
    await back();
    later(screenAgainMs);
    list.onScreen = ids(0, KEPT_PHOTOS_QUESTION.ids + 10);
    expect(await back()).toEqual([ids(0, KEPT_PHOTOS_QUESTION.ids)]);
    later(screenAgainMs);
    list.onScreen = [];
    expect(await back()).toEqual([]);
  });

  it("is asked for as soon as there is something to ask about, when the list was still empty", async () => {
    const { back, list } = world();
    const { loaded, onScreen } = list;
    Object.assign(list, { loaded: [], onScreen: [] });
    expect(await back()).toEqual([]);
    Object.assign(list, { loaded, onScreen });
    expect(await back()).toHaveLength(3);
  });

  it("has a round of its own for each list", async () => {
    const { back } = world();
    await back();
    expect((await back("a batch")).length).toBe(3);
  });

  const unclear: [string, () => Response | Promise<Response>][] = [
    ["offline", () => Promise.reject(new TypeError("offline"))],
    ["an error", () => Response.json({ gone: [id(60)] }, { status: 503 })],
    ["the limit of the hour", () => Response.json({ error: "slow down" }, { status: 429 })],
    ["nonsense", () => Response.json({ gone: [id(60), "x"] })],
  ];
  it.each(unclear)("hears nothing after %s, is asked for nothing more, and for all of it at the very next return", async (_, trouble) => {
    const { at, back, told } = world();
    at.gone.add(id(60));
    at.trouble = trouble;
    // However often: what was not answered costs nothing.
    for (let time = 0; time < atOnce * 2; time += 1) expect(await back()).toHaveLength(1);
    expect(told).toEqual([]);
    at.trouble = null;
    expect(await back()).toHaveLength(3);
    expect(told).toEqual([[id(60)]]);
  });

  it("goes on with the rest of a round that was broken off", async () => {
    const { at, back, later, list } = world();
    let turn = 0;
    at.trouble = () => ((turn += 1) === 1 ? Response.json({ gone: [] }) : new Response("", { status: 503 }));
    const [first] = await back();
    at.trouble = null;
    later(screenAgainMs);
    const next = (await back()).flat();
    expect(next.slice(0, 9)).toEqual(list.onScreen);
    expect(new Set([...first!, ...next])).toEqual(new Set(list.loaded));
    expect(next).toHaveLength(list.loaded.length - first!.length + list.onScreen.length);
  });

  it("begins afresh when the round was broken off long ago", async () => {
    const { at, back, later, list } = world();
    let turn = 0;
    at.trouble = () => ((turn += 1) === 1 ? Response.json({ gone: [] }) : new Response("", { status: 503 }));
    await back();
    at.trouble = null;
    later(oneBackMs * atOnce);
    expect((await back()).flat()).toHaveLength(list.loaded.length);
  });

  it("asks one thing at a time, though the member comes back again meanwhile", async () => {
    const { at, back, questions } = world();
    let release = () => {};
    at.trouble = () => new Promise((resolve) => (release = () => resolve(Response.json({ gone: [] }))));
    const first = back();
    expect(await back()).toEqual([]);
    at.trouble = null;
    release();
    await first;
    expect(questions).toHaveLength(3);
  });

  it("knows a list that was open before in this visit", () => {
    const { check } = world();
    expect([check.open(LIST), check.open(LIST), check.open("a batch")]).toEqual([false, true, false]);
  });
});

describe("somebody who switches between apps all day", () => {
  const HOUR = 60 * 60 * 1000;
  const most = DEVICE_PHOTO_LIMITS.thumb + DEVICE_PHOTO_LIMITS.display;
  it.each([
    ["every few seconds", 7_000, 48, 300],
    ["every twenty seconds", screenAgainMs, 192, 300],
    ["every minute, far down the Feed", allAgainMs, 960, 600],
    ["every minute, with a phone whose questions fit an hour worst", allAgainMs, 960, 29 * KEPT_PHOTOS_QUESTION.ids],
    ["every minute, with a full phone", allAgainMs, 960, most],
  ])("never uses up the pages of the hour: %s", async (_, everyMs, loaded, kept) => {
    const { back, later } = world({ loaded });
    const pages = new Map<number, number>();
    let now = 0;
    const count = (more: number) => pages.set(Math.floor(now / HOUR), (pages.get(Math.floor(now / HOUR)) ?? 0) + more);
    let [readAt, keptAt] = [0, 0];
    const keptQuestions = Math.ceil(kept / KEPT_PHOTOS_QUESTION.ids);
    count(1 + keptQuestions);
    while (now < 5 * HOUR) {
      now += everyMs;
      later(everyMs);
      if (now - readAt >= LISTS_FRESH_MS) [readAt] = [now, count(1)];
      if (now - keptAt >= Math.max(KEPT_PHOTOS_AGAIN_MS, keptQuestions * KEPT_PHOTOS_REST_MS)) [keptAt] = [now, count(keptQuestions)];
      count((await back()).length);
    }
    expect(Math.max(...pages.values())).toBeLessThanOrEqual(KEPT_PHOTOS_QUESTION.pages);
  });

  it("is still asked for about the screen, and in time about the rest, once the questions in hand are used", async () => {
    const { back, later, list } = world({ loaded: 960 });
    const seen = new Set<string>();
    let without = 0;
    for (let time = 0; time < 60; time += 1) {
      later(allAgainMs);
      const asked = await back();
      asked.flat().forEach((one) => seen.add(one));
      if (asked.length > 0) expect(asked[0]!.slice(0, 9)).toEqual(list.onScreen);
      without = asked.length > 0 ? 0 : without + 1;
      expect(without * allAgainMs).toBeLessThanOrEqual(oneBackMs);
    }
    expect(seen.size).toBe(960);
  });
});
