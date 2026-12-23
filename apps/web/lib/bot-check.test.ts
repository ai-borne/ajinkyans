import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOT_CHECK, type BotCheckPage, type TurnstileApi, botCheckLoader } from "./bot-check.ts";

const api = {} as TurnstileApi;

function madeUpPage() {
  const scripts: { src: string; loaded: () => void; failed: () => void }[] = [];
  let arrived: TurnstileApi | undefined;
  const page: BotCheckPage = {
    api: () => arrived,
    addScript: (src, loaded, failed) => void scripts.push({ src, loaded, failed }),
  };
  const arrive = (value: TurnstileApi | undefined = api) => {
    arrived = value;
    scripts.at(-1)!.loaded();
  };
  return { page, scripts, arrive };
}

describe("botCheckLoader", () => {
  it("asks for nothing until it is called, then once for everyone waiting", async () => {
    const { page, scripts, arrive } = madeUpPage();
    const load = botCheckLoader(page);
    assert.equal(scripts.length, 0);
    const all = Promise.all([load(), load(), load()]);
    assert.equal(scripts.length, 1);
    assert.equal(new URL(scripts[0]!.src).origin, BOT_CHECK);
    arrive();
    assert.deepEqual(await all, [api, api, api]);
    assert.equal(await load(), api);
    assert.equal(scripts.length, 1);
  });

  it("tells the caller when the script does not arrive, and asks again the next time", async () => {
    const { page, scripts, arrive } = madeUpPage();
    const load = botCheckLoader(page);
    const first = load();
    scripts[0]!.failed();
    await assert.rejects(first);
    const second = load();
    assert.equal(scripts.length, 2);
    arrive();
    assert.equal(await second, api);
  });

  it("counts a script that arrives without the check in it as a failure", async () => {
    const { page, scripts } = madeUpPage();
    const first = botCheckLoader(page)();
    scripts[0]!.loaded();
    await assert.rejects(first);
  });
});
