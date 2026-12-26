import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { WORKERS_FOLDER } from "./built-files.ts";
import { CLEAN_ROUNDS, MAX_ROUNDS, ROUND_EVERY_MS, builtFiles, liveSiteProblems, untilReady, type Ask } from "./live-site.ts";

const ON_PAGE = "/_next/static/chunks/v2-login.js";
const STYLES = "/_next/static/css/v2-look.css";
// The Feed's: no signed-out page names it, and it was one of these that phones could not get on 25 December 2026.
const ELSEWHERE = "/_next/static/chunks/v2-feed.js";
const BUILT = [ON_PAGE, STYLES, ELSEWHERE];
const PAGE = `<link rel="stylesheet" href="${STYLES}"/><script src="${ON_PAGE}"></script><script>["${ON_PAGE.slice(1)}"]</script>`;

/** The live site, all well unless a path is given another answer. */
function site(over: Record<string, { status?: number; cache?: string | null; body?: string } | "no line"> = {}) {
  const asked: string[] = [];
  const ask: Ask = async (path) => {
    asked.push(path);
    const known = path === "/login" || BUILT.includes(path);
    const answer = over[known ? path : "missing"] ?? {};
    if (answer === "no line") throw new Error("no line");
    const { status = known ? 200 : 404, cache = known ? "public, max-age=31536000, immutable" : "private, no-store", body = path === "/login" ? PAGE : "" } = answer;
    return { status, cacheControl: cache, text: async () => body };
  };
  return { ask, asked };
}

describe("the live site after a deploy", () => {
  it("has nothing wrong when every script answers and a missing one may not be kept", async () => {
    assert.deepEqual(await liveSiteProblems(site().ask, BUILT), []);
  });

  it("is asked for a made-up script, another each time, so no kept answer can stand in for a real one", async () => {
    const { ask, asked } = site();
    await liveSiteProblems(ask, BUILT);
    await liveSiteProblems(ask, BUILT);
    const madeUp = asked.filter((path) => path !== "/login" && !BUILT.includes(path));
    assert.equal(new Set(madeUp).size, 2);
    for (const path of madeUp) assert.match(path, /^\/_next\/static\/chunks\/[\w-]+\.js$/);
  });

  for (const [what, missing] of [
    ["a missing script may be kept for a year", { cache: "public, max-age=31536000, immutable" }],
    ["nothing says whether a missing script may be kept", { cache: null }],
    ["a missing script answers as if it were there", { status: 200 }],
  ] as const) {
    it(`is not ready when ${what}`, async () => {
      const [problem, ...others] = await liveSiteProblems(site({ missing }).ask, BUILT);
      assert.match(problem!, /made-up script/);
      assert.deepEqual(others, []);
    });
  }

  it("is not ready while a script is missing, on the login page or only elsewhere, and says which", async () => {
    for (const path of [ON_PAGE, STYLES, ELSEWHERE]) {
      const problems = await liveSiteProblems(site({ [path]: { status: 404 } }).ask, BUILT);
      assert.equal(problems.length, 1);
      assert.ok(problems[0]!.includes(path) && problems[0]!.includes("404"));
    }
  });

  it("is not ready while the login page is still the old version's, whose own scripts all answer", async () => {
    const old = { body: PAGE.replaceAll(ON_PAGE, "/_next/static/chunks/old.js") };
    const [problem] = await liveSiteProblems(site({ "/login": old }).ask, BUILT);
    assert.match(problem!, /old\.js/);
  });

  it("is not ready when the login page fails, or names no script at all", async () => {
    assert.match((await liveSiteProblems(site({ "/login": { status: 500 } }).ask, BUILT))[0]!, /login.*500/);
    assert.match((await liveSiteProblems(site({ "/login": { body: "<p>parking page</p>" } }).ask, BUILT))[0]!, /no script/);
  });

  it("takes no answer at all for a problem and not for the end of the check", async () => {
    for (const path of ["/login", ELSEWHERE, "missing"]) assert.equal((await liveSiteProblems(site({ [path]: "no line" }).ask, BUILT)).length, 1, path);
  });

  it("is never called ready against an empty build", async () => {
    assert.notDeepEqual(await liveSiteProblems(site().ask, []), []);
  });
});

describe("waiting for a deploy to spread", () => {
  /** Each round's problems in turn; the last is said again for good. */
  function rounds(...each: string[][]) {
    const waits: number[] = [];
    const said: string[] = [];
    let looked = 0;
    const run = untilReady({
      look: async () => each[Math.min(looked++, each.length - 1)]!,
      wait: async (ms) => void waits.push(ms),
      say: (line) => void said.push(line),
    });
    return { run, waits, said, looked: () => looked };
  }

  it("looks again until several rounds in a row are clean, since one place may answer from both versions", async () => {
    const flicker = rounds(["a.js"], [], ["a.js"], []);
    assert.deepEqual(await flicker.run, []);
    assert.equal(flicker.looked(), 3 + CLEAN_ROUNDS);
    assert.ok(CLEAN_ROUNDS > 1);
    assert.deepEqual(new Set(flicker.waits), new Set([ROUND_EVERY_MS]));
  });

  it("gives up after a few minutes with what is still wrong", async () => {
    const stuck = rounds(["a.js"]);
    assert.deepEqual(await stuck.run, ["a.js"]);
    assert.equal(stuck.looked(), MAX_ROUNDS);
    const minutes = (MAX_ROUNDS * ROUND_EVERY_MS) / 60_000;
    assert.ok(minutes >= 3 && minutes <= 10, `${minutes}`);
  });

  it("does not call it ready when the time runs out between two clean rounds", async () => {
    let looked = 0;
    const left = await untilReady({ look: async () => (++looked === MAX_ROUNDS ? [] : ["a.js"]), wait: async () => undefined, say: () => undefined });
    assert.notDeepEqual(left, []);
  });

  it("says what it waits for, once and not every round", async () => {
    const { run, said } = rounds(["a.js"], ["a.js"], ["b.js"], []);
    await run;
    assert.deepEqual(said.map((line) => /a\.js|b\.js/.exec(line)?.[0]), ["a.js", "b.js"]);
  });
});

describe("the files of a build", () => {
  it("are its scripts, its stylesheets and the HEIC decoder, by the addresses a phone asks for", () => {
    const dir = mkdtempSync(join(tmpdir(), "live-site-"));
    try {
      const all = [...BUILT, `/${WORKERS_FOLDER}/v2-worker.js`, `/${WORKERS_FOLDER}/v2-libheif.wasm`];
      for (const path of [...all, "/_next/static/chunks/v2-feed.js.map", "/sw.js"]) {
        mkdirSync(join(dir, path, ".."), { recursive: true });
        writeFileSync(join(dir, path), "");
      }
      assert.deepEqual(builtFiles(dir).sort(), all.sort());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the deploy command", () => {
  const script = readFileSync(join(import.meta.dirname, "../scripts/deploy-production.ts"), "utf8");

  it("says the site is ready to open on phones only after the check, and stops with an error when it fails", () => {
    const [sent, checked, failed, ready] = ['"deploy", "--prebuilt"', "await untilReady(", "if (wrong.length > 0) throw", "ready to open on phones"].map((words) => script.indexOf(words));
    assert.ok(sent! > 0 && sent! < checked! && checked! < failed! && failed! < ready!);
    assert.equal(script.split("ready to open on phones").length, 2);
  });
});
