import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_LIMITS, KEPT_PHOTOS_QUESTION } from "@ajinkyans/core";
import { GONE_PHOTOS_PATH } from "@ajinkyans/core/client";
import { checkKeptPhotos } from "./kept-photos-check.ts";

const id = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
const many = (count: number) => Array.from({ length: count }, (_, n) => id(n));

/** A phone with these photographs, and a server that answers each question in its turn. */
function world(kept: string[], answer: (asked: string[], turn: number) => Response | Promise<Response>) {
  const left = new Set(kept);
  const questions: string[][] = [];
  const paths: string[] = [];
  return {
    left,
    questions,
    paths,
    photos: { ids: async () => [...left], forget: async (...ids: string[]) => ids.forEach((one) => left.delete(one)) },
    ask: async (path: string, init?: RequestInit) => {
      const { photoIds } = JSON.parse(String(init?.body)) as { photoIds: string[] };
      paths.push(path);
      questions.push(photoIds);
      return answer(photoIds, questions.length - 1);
    },
  };
}

describe("the photographs kept on a phone, asked about", () => {
  it("loses those the member may not see any more, and no other", async () => {
    const phone = world(many(4), (asked) => Response.json({ gone: asked.filter((one) => one === id(1) || one === id(2)) }));
    assert.equal(await checkKeptPhotos(phone), true);
    assert.deepEqual([...phone.left], [id(0), id(3)]);
    assert.deepEqual(phone.paths, [GONE_PHOTOS_PATH]);
  });

  it("asks nothing when nothing is kept", async () => {
    const phone = world([], () => assert.fail("asked"));
    assert.equal(await checkKeptPhotos(phone), true);
  });

  it("asks about a full store in several questions, every photograph once, within the pace the server allows", async () => {
    const full = many(DEVICE_PHOTO_LIMITS.thumb + DEVICE_PHOTO_LIMITS.display);
    const last = full.at(-1)!;
    const phone = world(full, (asked) => Response.json({ gone: asked.filter((one) => one === last) }));
    assert.equal(await checkKeptPhotos(phone), true);
    assert.ok(phone.questions.every(({ length }) => length > 0 && length <= KEPT_PHOTOS_QUESTION.ids));
    assert.deepEqual(phone.questions.flat(), full);
    assert.ok(phone.questions.length * 5 < KEPT_PHOTOS_QUESTION.pages, "a full phone can be looked through several times in an hour");
    assert.equal(phone.left.size, full.length - 1);
  });

  const unclear: [string, () => Response | Promise<Response>][] = [
    ["no line", () => Promise.reject(new TypeError("offline"))],
    ["an error", () => Response.json({ gone: [id(0)] }, { status: 503 })],
    ["too many questions", () => Response.json({ error: "slow down" }, { status: 429 })],
    ["an empty answer", () => new Response("")],
    ["nonsense", () => new Response("<html>")],
    ["half an answer", () => new Response(`{"gone":["${id(0)}"`)],
    ["one that names a photograph nobody asked about", () => Response.json({ gone: [id(0), id(999)] })],
    ["one that is too long", () => Response.json({ gone: many(KEPT_PHOTOS_QUESTION.ids + 5) })],
  ];
  for (const [what, answer] of unclear) {
    it(`loses nothing for ${what}, and says that it has to be asked again`, async () => {
      const phone = world(many(60), answer);
      assert.equal(await checkKeptPhotos(phone), false);
      assert.equal(phone.left.size, 60);
      assert.equal(phone.questions.length, 1, "the rest is not asked while the answers are unclear");
    });
  }

  it("keeps to what was clear when a later answer is not", async () => {
    const phone = world(many(60), (asked, turn) => (turn === 0 ? Response.json({ gone: [asked[0]] }) : new Response("", { status: 500 })));
    assert.equal(await checkKeptPhotos(phone), false);
    assert.equal(phone.left.size, 59);
  });
});
