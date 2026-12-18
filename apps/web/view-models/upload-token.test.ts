import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { TOKEN_POOL_SIZE, createTokenPool, tokenSlots } from "./upload-token.ts";
import { UPLOAD_CONCURRENCY } from "./upload-queue.ts";

function setup(options: { size?: number; timeoutMs?: number; freshMs?: number } = {}) {
  const log: string[] = [];
  let clock = 0;
  const pool = createTokenPool({ failed: copy.upload.failed, now: () => clock, ...options });
  const size = options.size ?? TOKEN_POOL_SIZE;
  for (let slot = 0; slot < size; slot += 1) {
    pool.onReady(slot, {
      execute: () => log.push(`execute:${slot}`),
      reset: () => log.push(`reset:${slot}`),
    });
  }
  return { pool, log, tick: (ms: number) => (clock += ms) };
}

describe("upload token pool", () => {
  it("keeps one more token in flight than the number of uploads", () => {
    assert.equal(TOKEN_POOL_SIZE, UPLOAD_CONCURRENCY + 1);
  });

  it("starts every widget at once instead of one after another", () => {
    const { pool, log } = setup();
    pool.begin(3);
    assert.deepEqual(log, ["execute:0", "execute:1", "execute:2"]);
    pool.end();
  });

  it("never runs more widgets than the pool holds", () => {
    const { pool, log } = setup();
    pool.begin(10);
    assert.equal(log.length, TOKEN_POOL_SIZE);
    pool.end();
  });

  it("starts only as many widgets as there are photographs", () => {
    const { pool, log } = setup();
    pool.begin(1);
    assert.deepEqual(log, ["execute:0"]);
    pool.end();
  });

  it("hands each token to exactly one photograph", async () => {
    const { pool } = setup();
    pool.begin(3);
    const requests = [pool.nextToken(), pool.nextToken(), pool.nextToken()];
    pool.onToken(2, "c");
    pool.onToken(0, "a");
    pool.onToken(1, "b");
    const tokens = await Promise.all(requests);
    assert.equal(new Set(tokens).size, 3);
    assert.deepEqual([...tokens].sort(), ["a", "b", "c"]);
    pool.end();
  });

  it("keeps a token that arrives before it is asked for, and hands it out once", async () => {
    const { pool, log } = setup();
    pool.begin(2);
    pool.onToken(0, "early");
    assert.equal(await pool.nextToken(), "early");
    const second = pool.nextToken();
    pool.onToken(1, "later");
    assert.equal(await second, "later");
    assert.equal(log.filter((entry) => entry.startsWith("execute")).length, 2);
    pool.end();
  });

  it("resets a used widget before it solves again, and refills as tokens are used", async () => {
    const { pool, log } = setup();
    pool.begin(5);
    pool.onToken(0, "a");
    pool.onToken(1, "b");
    pool.onToken(2, "c");
    assert.equal(await pool.nextToken(), "a");
    assert.deepEqual(log.slice(-2), ["reset:0", "execute:0"]);
    pool.end();
  });

  it("never hands out a token older than the freshness window", async () => {
    const { pool, log, tick } = setup({ freshMs: 1000 });
    pool.begin(1);
    pool.onToken(0, "old");
    tick(2000);
    const request = pool.nextToken();
    assert.deepEqual(log.slice(-2), ["reset:0", "execute:0"]);
    pool.onToken(0, "new");
    assert.equal(await request, "new");
    pool.end();
  });

  it("drops a stored token the widget reports as expired", async () => {
    const { pool, log } = setup();
    pool.begin(1);
    pool.onToken(0, "stale");
    pool.onToken(0, "");
    const request = pool.nextToken();
    assert.deepEqual(log.slice(-2), ["reset:0", "execute:0"]);
    pool.onToken(0, "fresh");
    assert.equal(await request, "fresh");
    pool.end();
  });

  it("fails one photograph when its check fails and lets the others finish", async () => {
    const { pool } = setup();
    pool.begin(2);
    const first = pool.nextToken();
    const second = pool.nextToken();
    const rejected = assert.rejects(first, new Error(copy.upload.failed));
    pool.onToken(0, "");
    await rejected;
    pool.onToken(1, "b");
    assert.equal(await second, "b");
    pool.end();
  });

  it("does not fail a photograph while another widget can still serve it", async () => {
    const { pool } = setup();
    pool.begin(3);
    const request = pool.nextToken();
    pool.onToken(2, "");
    pool.onToken(0, "a");
    assert.equal(await request, "a");
    pool.end();
  });

  it("does not retry a failed background check in a loop", () => {
    const { pool, log } = setup();
    pool.begin(3);
    pool.onToken(0, "");
    pool.onToken(1, "");
    pool.onToken(2, "");
    assert.equal(log.filter((entry) => entry.startsWith("execute")).length, 3);
    pool.end();
  });

  it("fails a photograph whose check takes too long, then recovers", async () => {
    const { pool, log } = setup({ timeoutMs: 5 });
    const slow = pool.nextToken();
    await assert.rejects(slow, new Error(copy.upload.failed));
    pool.onToken(0, "late");
    const retry = pool.nextToken();
    assert.deepEqual(log.slice(-2), ["reset:0", "execute:0"]);
    pool.onToken(0, "fresh");
    assert.equal(await retry, "fresh");
    pool.end();
  });

  it("waits for a widget to be ready before asking for a token", async () => {
    const log: string[] = [];
    const pool = createTokenPool({ failed: copy.upload.failed });
    const request = pool.nextToken();
    assert.equal(log.length, 0);
    pool.onReady(0, { execute: () => log.push("execute"), reset: () => log.push("reset") });
    assert.deepEqual(log, ["execute"]);
    pool.onToken(0, "ok");
    assert.equal(await request, "ok");
    pool.end();
  });

  it("discards unused tokens when the attempt ends", async () => {
    const { pool, log } = setup();
    pool.begin(3);
    pool.onToken(0, "unused");
    pool.end();
    pool.onToken(1, "late");
    const request = pool.nextToken();
    assert.deepEqual(log.slice(-2), ["reset:0", "execute:0"]);
    pool.onToken(0, "fresh");
    assert.equal(await request, "fresh");
    pool.end();
  });

  it("fails photographs still waiting when the attempt ends", async () => {
    const { pool } = setup();
    pool.begin(1);
    const waiting = pool.nextToken();
    const rejected = assert.rejects(waiting, new Error(copy.upload.failed));
    pool.end();
    await rejected;
  });
});

describe("token slots", () => {
  it("routes each widget's callbacks to its own slot", async () => {
    const pool = createTokenPool({ failed: copy.upload.failed });
    const slots = tokenSlots(pool, 2);
    const log: string[] = [];
    slots[1]?.onReady({ execute: () => log.push("execute"), reset: () => log.push("reset") });
    pool.begin(1);
    assert.deepEqual(log, ["execute"]);
    const request = pool.nextToken();
    slots[1]?.onToken("routed");
    assert.equal(await request, "routed");
    pool.end();
  });

  it("shows the first widget as before and keeps the others out of sight", () => {
    const pool = createTokenPool({ failed: copy.upload.failed });
    const slots = tokenSlots(pool, 3);
    assert.equal(slots.length, 3);
    assert.equal(slots[0]?.appearance, undefined);
    assert.equal(slots[1]?.appearance, "interaction-only");
    assert.equal(slots[2]?.appearance, "interaction-only");
  });
});
