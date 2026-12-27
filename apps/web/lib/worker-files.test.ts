import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKERS_FOLDER } from "./built-files.ts";
import { workerFile, type Assets } from "./worker-files.ts";

const THERE = `/${WORKERS_FOLDER}/a-1.js`;

function store(answer: () => Promise<Response> = async () => new Response("run()", { headers: { "content-type": "text/javascript" } })) {
  const asked: string[] = [];
  const assets: Assets = {
    fetch: async (request) => {
      asked.push(new URL(request.url).pathname);
      return asked.at(-1) === THERE ? answer() : new Response(null, { status: 404 });
    },
  };
  return { asked, assets };
}
const ask = (assets: Assets, path: string, init?: RequestInit) => workerFile(new Request(`https://ajinkyans.com${path}`, init), assets);

describe("a file for a worker that a page starts", () => {
  it("comes from the build's own files, and is kept for good: its name changes with what is in it", async () => {
    const answer = await ask(store().assets, THERE);
    assert.deepEqual([answer?.status, await answer?.text(), answer?.headers.get("content-type")], [200, "run()", "text/javascript"]);
    assert.equal(answer?.headers.get("cache-control"), "public, max-age=31536000, immutable");
  });

  it("is left to the app when it is missing, so its answer is one that no phone keeps", async () => {
    const { assets, asked } = store();
    assert.equal(await ask(assets, `/${WORKERS_FOLDER}/not-there-yet.js`), null);
    assert.equal(asked.length, 1);
    assert.equal(await ask(store(async () => new Response(null, { status: 500 })).assets, THERE), null);
  });

  it("is still the file when the browser only asks whether its copy is good", async () => {
    const answer = await ask(store(async () => new Response(null, { status: 304 })).assets, THERE, { headers: { "if-none-match": "one" } });
    assert.equal(answer?.status, 304);
  });

  it("is the only thing looked for there: every other address goes to the app untouched", async () => {
    const { assets, asked } = store();
    for (const path of ["/", "/feed", "/_next/static/chunks/a.js", `/${WORKERS_FOLDER}`, `/x/${WORKERS_FOLDER}/a.js`]) assert.equal(await ask(assets, path), null, path);
    assert.equal(await ask(assets, THERE, { method: "POST" }), null);
    assert.deepEqual(asked, []);
  });
});
