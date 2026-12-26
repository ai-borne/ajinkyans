import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_HEIC_PIXELS } from "@ajinkyans/core";
import { fakeClock, settle } from "../screen-test/fake-line.ts";
import { HEIC_DECODE_MS, HEIC_LOAD_MS, webHeicDecoder, type HeicWorker } from "./heic-decoder-web.ts";
import { HeicFailure } from "./heic-failure.ts";
import type { HeicAnswer, HeicAsk } from "./heic-picture.ts";

const photo = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/heic" });
const failsWith = (reason: string) => (error: unknown) => error instanceof HeicFailure && error.reason === reason;

function browser({ fetchDecoder = async () => new ArrayBuffer(8), noWorker = false } = {}) {
  const clock = fakeClock();
  const workers: { asked: HeicAsk[]; ended: number; say: (answer: HeicAnswer) => void; breakDown: () => void }[] = [];
  const startWorker = () => {
    if (noWorker) throw new Error("no worker");
    const worker: HeicWorker = { onmessage: null, onerror: null, postMessage: (ask) => void one.asked.push(ask), terminate: () => void (one.ended += 1) };
    const one = { asked: [] as HeicAsk[], ended: 0, say: (data: HeicAnswer) => worker.onmessage?.({ data } as MessageEvent<HeicAnswer>), breakDown: () => worker.onerror?.() };
    workers.push(one);
    return worker;
  };
  return { clock, workers, decode: webHeicDecoder({ startWorker, fetchDecoder, timers: clock.timers }) };
}

describe("opening a HEIC in a worker", () => {
  it("hands over the photograph and the decoder, gives back the picture, and ends the worker", async () => {
    const { decode, workers, clock } = browser();
    const opened = decode(photo);
    await settle();
    workers[0]!.say({ kind: "ready" });
    await settle();
    const [asked] = workers[0]!.asked;
    assert.deepEqual([...new Uint8Array(asked!.photo)], [1, 2, 3]);
    assert.deepEqual([asked!.decoder.byteLength, asked!.maxPixels], [8, MAX_HEIC_PIXELS]);
    let closed = 0;
    const bitmap = { width: 30, height: 40, close: () => void (closed += 1) } as unknown as ImageBitmap;
    workers[0]!.say({ kind: "picture", bitmap });
    const picture = await opened;
    assert.deepEqual([picture.image, picture.width, picture.height], [bitmap, 30, 40]);
    picture.close();
    assert.equal(closed, 1);
    assert.equal(workers[0]!.ended, 1);
    assert.deepEqual(clock.left(), []);
  });

  it("starts a new worker for each photograph, so nothing of one is left for the next", async () => {
    const { decode, workers } = browser();
    for (let turn = 0; turn < 2; turn += 1) {
      const opened = decode(photo);
      await settle();
      workers[turn]!.say({ kind: "ready" });
      await settle();
      workers[turn]!.say({ kind: "failed", reason: "unreadable" });
      await assert.rejects(opened, failsWith("unreadable"));
    }
    assert.deepEqual(workers.map(({ ended }) => ended), [1, 1]);
  });

  it("ends one that takes too long: a file can be made to keep a decoder busy for ever", async () => {
    const { decode, workers, clock } = browser();
    const opened = assert.rejects(decode(photo), failsWith("timedOut"));
    await settle();
    workers[0]!.say({ kind: "ready" });
    await settle();
    await clock.pass(HEIC_DECODE_MS - 1);
    assert.equal(workers[0]!.ended, 0);
    await clock.pass(1);
    await opened;
    assert.equal(workers[0]!.ended, 1);
  });

  it("tells a worker that breaks down over a photograph from one that never arrived", async () => {
    const { decode, workers } = browser();
    const crashed = assert.rejects(decode(photo), failsWith("crashed"));
    await settle();
    workers[0]!.say({ kind: "ready" });
    await settle();
    workers[0]!.breakDown();
    await crashed;
    const absent = assert.rejects(decode(photo), failsWith("notLoaded"));
    await settle();
    workers[1]!.breakDown();
    await absent;
    assert.deepEqual(workers.map(({ ended }) => ended), [1, 1]);
  });

  it("says that the decoder did not arrive when it cannot be fetched, started, or had in time", async () => {
    const refused = browser({ fetchDecoder: async () => Promise.reject(new TypeError("Failed to fetch")) });
    await assert.rejects(refused.decode(photo), failsWith("notLoaded"));
    assert.equal(refused.workers[0]!.ended, 1);
    await assert.rejects(browser({ noWorker: true }).decode(photo), failsWith("notLoaded"));
    const slow = browser();
    const late = assert.rejects(slow.decode(photo), failsWith("notLoaded"));
    await settle();
    await slow.clock.pass(HEIC_LOAD_MS);
    await late;
    assert.equal(slow.workers[0]!.ended, 1);
  });
});
