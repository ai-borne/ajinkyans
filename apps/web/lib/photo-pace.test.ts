import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import config from "../cloudflare.config.ts";
import { OPENED_ALERT, REFUSALS_ALERT } from "./alert-limits.ts";
import type { Limiter } from "./diagnostics-limit.ts";
import { withDiagnostics } from "./diagnostics-server.ts";
import { notePhotoOpened } from "./photo-pace.ts";

/** A counter like Cloudflare's: so many for each key, then no more. */
function counterOf(limit: number): Limiter & { keys: string[] } {
  const keys: string[] = [];
  return { keys, limit: async ({ key }) => {
    keys.push(key);
    return { success: keys.filter((one) => one === key).length <= limit };
  } };
}
const broken: Limiter = { limit: () => Promise.reject(new Error("words")) };

async function open(times: number, { counter = counterOf(3), alerts = counterOf(1), member = "m1", variant = "display" }: { counter?: Limiter; alerts?: Limiter; member?: string; variant?: string } = {}) {
  const sent: DiagnosticEvent[] = [];
  const kept: Promise<unknown>[] = [];
  const handler = withDiagnostics(async () => (await notePhotoOpened({ counter, alerts }, member, variant), new Response()), {
    relay: { send: async (event) => void sent.push(event) },
    limiter: counterOf(100),
    keepGoing: (work) => void kept.push(work),
    release: "58df1bf",
  });
  for (let n = 0; n < times; n += 1) await handler(new Request("https://ajinkyans.com/api/v1/photos/x/image/display"));
  await Promise.all(kept);
  return sent;
}

describe("the pace at which one member opens photographs", () => {
  it("is told once when it is past the number, with that number and nobody's id", async () => {
    assert.deepEqual(await open(3), []);
    const sent = await open(8);
    assert.deepEqual(sent.map(({ tags }) => tags), [{ area: "opening", side: "server", count: OPENED_ALERT }]);
    assert.doesNotMatch(JSON.stringify(sent), /m1/);
  });

  it("is counted for each member apart, and for the large pictures alone", async () => {
    const counter = counterOf(3);
    assert.deepEqual([...(await open(3, { counter })), ...(await open(3, { counter, member: "m2" }))], []);
    assert.deepEqual(await open(9, { variant: "thumb" }), []);
    assert.equal((await open(4, { variant: "master" })).length, 1);
  });

  it("is not told when it cannot be counted", async () => {
    assert.deepEqual([...(await open(9, { counter: broken })), ...(await open(9, { alerts: broken }))], []);
  });

  it("is counted by the picture route after its answer has gone, so no picture waits for it", () => {
    const route = readFileSync(new URL("../app/api/v1/photos/[id]/image/[variant]/route.ts", import.meta.url), "utf8");
    assert.match(route, /afterResponse\(notePhotoOpened\(\{ counter, alerts \}, auth\.userId, variant\)\)/);
  });
});

describe("refused requests", () => {
  const ask = async (statuses: number[], refusals = { counter: counterOf(2) as Limiter, alerts: counterOf(1) as Limiter }) => {
    const sent: DiagnosticEvent[] = [];
    const kept: Promise<unknown>[] = [];
    const answers = [...statuses];
    const handler = withDiagnostics(async () => new Response(null, { status: answers.shift() }), {
      relay: { send: async (event) => void sent.push(event) },
      limiter: counterOf(100),
      keepGoing: (work) => void kept.push(work),
      release: "58df1bf",
      refusals,
    });
    for (const _ of statuses) await handler(new Request("https://ajinkyans.com/api/v1/feed"));
    await Promise.all(kept);
    await Promise.all(kept);
    return sent.map(({ tags }) => tags);
  };

  it("are told once when there are too many of them, everybody's together", async () => {
    assert.deepEqual(await ask([401, 403]), []);
    assert.deepEqual(await ask([401, 403, 429, 401, 403]), [{ area: "refusals", side: "server", count: REFUSALS_ALERT }]);
  });

  it("are neither a page that is not there nor a form filled in wrong", async () => {
    assert.deepEqual(await ask([404, 400, 404, 400, 200, 302, 404]), []);
  });
});

describe("Cloudflare's counters", () => {
  const env = config.worker.env as Record<string, { type: string; namespace?: string; simple?: { limit: number; period: number } }>;

  it("have the numbers the code gives, each its own place, and one alert of a kind in a minute", () => {
    assert.deepEqual([env.PHOTOGRAPHS_OPENED?.simple, env.REQUESTS_REFUSED?.simple, env.ALERTS?.simple], [
      { limit: OPENED_ALERT, period: 60 },
      { limit: REFUSALS_ALERT, period: 60 },
      { limit: 1, period: 60 },
    ]);
    const places = Object.values(env).filter(({ type }) => type === "rate-limit").map(({ namespace }) => namespace);
    assert.equal(new Set(places).size, places.length);
  });
});
